/**
 * Private difference list: the stored vendor segment and KPI series (Fiscal.ai) against the figures read
 * from each company's own documents (its IR payload). Stored files only; no provider call, no credit;
 * no figure is changed. For companies with figures of their own; the others show the vendor's series on
 * the IR data tab, named as the vendor's (src/components/ir/vendor-kpis.tsx).
 *
 *   bun scripts/vendor-kpis-diff.ts                 # every company with both, report written
 *   bun scripts/vendor-kpis-diff.ts --dry           # print the summary, write nothing
 *   bun scripts/vendor-kpis-diff.ts --tickers=AAL,AAPL
 *
 * Report: datasets/ops/vendor-diff/segments-kpis.json (private: ops/ is closed to app users), and a
 * job_runs row with the totals. Pairing and comparison rules: src/lib/ir/vendor-diff.ts.
 */
import { args, dbGate, log, sb, selectAll } from "./lib/supa";
import { coverageOf } from "../src/lib/coverage";
import type { IrPayload } from "../src/lib/ir/payload";
import { IR_PAYLOAD_VIEW_MAX } from "../src/lib/ir/payload-view";
import { diffCompany, type CompanyDiff } from "../src/lib/ir/vendor-diff";
import { VENDOR_KPI_DIR, vendorKpis, type VendorKpiFile } from "../src/lib/ir/vendor-kpis";

const B = sb.storage.from("datasets");
const dry = !!args.dry;
const started = new Date().toISOString();
const only = typeof args.tickers === "string" ? new Set(args.tickers.split(",").map((t: string) => t.trim().toUpperCase())) : null;

const files = new Set<string>();
for (let off = 0; ; off += 1000) {
  const { data, error } = await B.list(VENDOR_KPI_DIR, { limit: 1000, offset: off, sortBy: { column: "name", order: "asc" } });
  if (error) throw new Error(error.message);
  for (const f of data ?? []) if (f.name.endsWith(".json")) files.add(f.name.slice(0, -5));
  if (!data || data.length < 1000) break;
}
const rows = await selectAll<{ ticker: string; payload_path: string | null; payload_bytes: number | null; n: unknown }>((a, b) =>
  sb.from("ir_company_series").select("ticker, payload_path, payload_bytes, n:stats->series").order("ticker").range(a, b),
);
const todo = rows.filter((r) => Number(r.n ?? 0) > 0 && r.payload_path && files.has(r.ticker) && coverageOf(r.ticker) && (!only || only.has(r.ticker)));
log(`${files.size} vendor files, ${rows.length} companies with a stored payload, ${todo.length} with both`);

const out: CompanyDiff[] = [];
const skipped: string[] = [];
const failures: string[] = [];
const queue = [...todo];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let r = queue.shift(); r; r = queue.shift()) {
      try {
        if ((r.payload_bytes ?? 0) > IR_PAYLOAD_VIEW_MAX) {
          skipped.push(`${r.ticker}: payload of ${Math.round((r.payload_bytes ?? 0) / 1e6)} MB`);
          continue;
        }
        await dbGate("vendor-kpis-diff");
        const [v, p] = await Promise.all([B.download(`${VENDOR_KPI_DIR}/${r.ticker}.json`), sb.storage.from("ir-documents").download(r.payload_path!)]);
        if (v.error || !v.data) throw new Error(`vendor file: ${v.error?.message ?? "no body"}`);
        if (p.error || !p.data) throw new Error(`payload: ${p.error?.message ?? "no body"}`);
        const k = vendorKpis(r.ticker, JSON.parse(await v.data.text()) as VendorKpiFile);
        if (!k) {
          skipped.push(`${r.ticker}: vendor file holds no usable series`);
          continue;
        }
        const payload = JSON.parse(await p.data.text()) as IrPayload;
        if (payload.ticker !== r.ticker) throw new Error(`payload is ${payload.ticker}'s`);
        out.push(diffCompany(k, payload));
        if (out.length % 100 === 0) log(`${out.length} of ${todo.length} compared`);
      } catch (e) {
        failures.push(`${r.ticker}: ${(e as Error).message}`);
      }
    }
  }),
);
out.sort((a, b) => a.ticker.localeCompare(b.ticker));

const sum = (f: (c: CompanyDiff) => number) => out.reduce((n, c) => n + f(c), 0);
const kinds: Record<string, number> = {};
for (const c of out) for (const l of c.lines) for (const d of l.differ) kinds[d.kind] = (kinds[d.kind] ?? 0) + 1;
const totals = {
  companies: out.length,
  vendorLines: sum((c) => c.vendorLines),
  paired: sum((c) => c.paired),
  unpaired: sum((c) => c.unpaired.length),
  compared: sum((c) => c.compared),
  agree: sum((c) => c.agree),
  differ: sum((c) => c.differ),
  kinds,
  companiesWithNoPair: out.filter((c) => !c.paired).length,
  companiesAllAgree: out.filter((c) => c.compared > 0 && !c.differ).length,
  companiesWithDifferences: out.filter((c) => c.differ > 0).length,
  skipped: skipped.length,
  failed: failures.length,
};
log(JSON.stringify(totals));
const worst = [...out].filter((c) => c.differ > 0).sort((a, b) => b.differ / b.compared - a.differ / a.compared || b.differ - a.differ).slice(0, 15);
log("largest share differing:", worst.map((c) => `${c.ticker} ${c.differ}/${c.compared}`).join(", "));
if (skipped.length) log("skipped:", skipped.slice(0, 12).join(" | "));
if (failures.length) log("failed:", failures.slice(0, 12).join(" | "));

if (!dry && !only) {
  const report = { at: new Date().toISOString(), vendor: "Fiscal.ai", rules: "src/lib/ir/vendor-diff.ts", totals, skipped, failures, companies: out };
  const up = await B.upload("ops/vendor-diff/segments-kpis.json", new Blob([JSON.stringify(report)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
  if (up.error) throw new Error(`report not stored: ${up.error.message}`);
  log("report stored: datasets/ops/vendor-diff/segments-kpis.json");
  await sb.from("job_runs").insert({ job: "vendor-kpis-diff", started_at: started, finished_at: new Date().toISOString(), ok: failures.length === 0, items: out.length, detail: totals as never });
} else if (args.show) {
  for (const c of out) {
    log(`${c.ticker}: ${c.paired}/${c.vendorLines} paired, ${c.agree}/${c.compared} agree`);
    for (const l of c.lines) log(`  ${l.table}: ${l.vendor} = ${l.ours} [${l.agree}/${l.compared}]`, l.differ.slice(0, 3).map((d) => `${d.freq}${d.end} v=${d.vendor} o=${d.ours} ${d.kind}`).join("; "));
    log("  unpaired:", c.unpaired.join("; "));
  }
}
process.exit(failures.length ? 1 : 0);
