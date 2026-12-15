/**
 * Brings the stored vendor call transcripts (datasets/vendor/fiscal-ai/events__transcript/{T}.json) into
 * the call tables the Calls page and call search read. No provider call, no credit: stored files only.
 *
 *   bun scripts/vendor-calls-import.ts            # every covered company with a stored file
 *   bun scripts/vendor-calls-import.ts --dry      # count what would change, write nothing
 *   bun scripts/vendor-calls-import.ts --tickers=HP,KLIC
 *
 * Rules (pure part: src/lib/transcripts/stored.ts):
 * - a call is stored as the vendor's (source_kind 'vendor', source_name 'Fiscal.ai'), never as the company's;
 * - a period the company's own or a published transcript already covers is left to that copy: same fiscal
 *   quarter, or a call dated within three days;
 * - a call already stored at the same file version is not rewritten; a call row and its turns are replaced
 *   together, turns first removed, so a reader never sees a half-written call.
 */
import { args, dbGate, log, sb, selectAll } from "./lib/supa";
import { COVERAGE, coverageOf } from "../src/lib/coverage";
import { vendorCall, type StoredDoc, type VendorPage } from "../src/lib/transcripts/stored";

const B = sb.storage.from("datasets");
const DIR = "vendor/fiscal-ai/events__transcript";
const dry = !!args.dry;
const DAY = 86400_000;

async function listFiles() {
  const out: string[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error } = await B.list(DIR, { limit: 1000, offset: off, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(error.message);
    for (const f of data ?? []) if (f.name.endsWith(".json")) out.push(f.name.slice(0, -5));
    if (!data || data.length < 1000) return out;
  }
}

const only = typeof args.tickers === "string" ? new Set(args.tickers.split(",").map((t: string) => t.trim().toUpperCase())) : null;
const files = (await listFiles()).filter((t) => coverageOf(t) && (!only || only.has(t)));
log(`${files.length} covered companies with a stored vendor transcript file (${COVERAGE.length} covered)`);

type Row = Pick<StoredDoc, "call_id" | "ticker" | "call_date" | "fiscal_year" | "fiscal_quarter" | "source_kind" | "version">;
const existing = await selectAll<Row>((from, to) => sb.from("call_documents").select("call_id,ticker,call_date,fiscal_year,fiscal_quarter,source_kind,version").order("call_id").range(from, to));
const byTicker = new Map<string, Row[]>();
for (const r of existing) (byTicker.get(r.ticker) ?? byTicker.set(r.ticker, []).get(r.ticker)!).push(r);

const tally = { files: 0, calls: 0, added: 0, replaced: 0, same: 0, coveredByOwn: 0, unusable: 0, failed: 0, companiesGained: 0 };
const failures: string[] = [];
const queue = [...files];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      try {
        const { data, error } = await B.download(`${DIR}/${t}.json`);
        if (error || !data) throw new Error(error?.message ?? "no body");
        const file = JSON.parse(await data.text()) as { pages?: VendorPage[] };
        tally.files++;
        const rows = byTicker.get(t) ?? [];
        const own = rows.filter((r) => r.source_kind !== "vendor");
        let gained = false;
        for (const page of file.pages ?? []) {
          const call = vendorCall(t, coverageOf(t)!.shortName, page);
          if (!call) { tally.unusable++; continue; }
          tally.calls++;
          const { doc, passages } = call;
          const at = Date.parse(doc.call_date!);
          if (own.some((r) => (r.fiscal_year === doc.fiscal_year && r.fiscal_quarter === doc.fiscal_quarter) || (r.call_date && Math.abs(Date.parse(r.call_date) - at) <= 3 * DAY))) { tally.coveredByOwn++; continue; }
          const prev = rows.find((r) => r.call_id === doc.call_id);
          if (prev?.version === doc.version) { tally.same++; continue; }
          if (!dry) {
            await dbGate("vendor-calls");
            // Document first without turns would show an empty call: remove the old turns, upsert the row, add the turns.
            if (prev) { const del = await sb.from("call_passages").delete().eq("call_id", doc.call_id); if (del.error) throw new Error(del.error.message); }
            const up = await sb.from("call_documents").upsert(doc as never, { onConflict: "call_id" });
            if (up.error) throw new Error(up.error.message);
            for (let i = 0; i < passages.length; i += 200) {
              const ins = await sb.from("call_passages").insert(passages.slice(i, i + 200) as never);
              if (ins.error) {
                // Never leave a call whose row counts turns that are not there.
                await sb.from("call_documents").delete().eq("call_id", doc.call_id);
                throw new Error(ins.error.message);
              }
            }
          }
          if (prev) tally.replaced++; else tally.added++;
          if (!rows.length) gained = true;
        }
        if (gained) tally.companiesGained++;
        if (tally.files % 200 === 0) log(JSON.stringify(tally));
      } catch (e) {
        tally.failed++;
        failures.push(`${t}: ${(e as Error).message.slice(0, 120)}`);
      }
    }
  }),
);
log(dry ? "DRY RUN, nothing written" : "done", JSON.stringify(tally));
if (failures.length) log("failed:", failures.slice(0, 20).join(" | "));
if (!dry) await sb.from("job_runs").insert({ job: "vendor-calls-import", started_at: new Date().toISOString(), finished_at: new Date().toISOString(), ok: failures.length === 0, items: tally.added + tally.replaced, detail: { ...tally, failures: failures.slice(0, 20) } as never });
process.exit(failures.length ? 1 : 0);
