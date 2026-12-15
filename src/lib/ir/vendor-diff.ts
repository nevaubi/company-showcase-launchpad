// Private comparison of a vendor's segment and KPI series with the figures read from the company's own
// documents (the IR payload). Pure; run by scripts/vendor-kpis-diff.ts, never by a page. It changes no
// figure: where the two differ, the list says so with both numbers, and a person or a rebuild decides.
// A vendor line is paired with one of ours only on the names: every word of the vendor's name is in our
// line's name, measure or table, and our line's own name adds no other word. Values never choose the
// pairing, so the comparison cannot flatter itself.
import type { IrPayload, PayloadSeries } from "./payload";
import type { VendorKpis, VendorRow } from "./vendor-kpis";

const STOP = new Set(["total", "and", "of", "the", "by", "from", "in", "for", "segment", "segments", "group", "inc", "corp", "company"]);
const SAME: Record<string, string> = {
  revenues: "revenue", sales: "revenue", ebit: "operating income", profit: "income", loss: "income", incl: "including", "u.s": "us", "u.s.": "us",
  capex: "capital expenditures", expenditure: "expenditures", stores: "store", customers: "customer", subscribers: "subscriber", units: "unit",
};
const MEASURE: Record<string, string> = {
  revenue: "revenue", operating_income: "operating income", gross_profit: "gross income", net_income: "net income", ebitda: "ebitda", assets: "assets", capex: "capital expenditures",
};
const MEASURE_WORDS = new Set(["revenue", "income", "operating", "gross", "net", "ebitda", "assets", "capital", "expenditures", "earnings", "margin", "adjusted", "expense", "expenses", "cost", "costs", "interest", "non"]);
/** The words of a line name: lower case, bracketed notes and punctuation dropped, plurals and synonyms folded. */
export function nameWords(name: string): string[] {
  const out: string[] = [];
  const text = name.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/&/g, " and ").replace(/[\u2013\u2014\-/:,]/g, " ").replace(/[^a-z0-9. ]/g, "");
  for (const raw of text.split(/\s+/)) {
    const w = raw.replace(/\.+$/, "");
    if (!w) continue;
    for (const x of (SAME[w] ?? w).split(" ")) if (!STOP.has(x)) out.push(x);
  }
  return out;
}

const unitClass = (u: string): "money" | "percent" | "other" => (u === "usd" ? "money" : u === "pct" ? "percent" : "other");
const rowClass = (r: Pick<VendorRow, "unit" | "money">): "money" | "percent" | "other" => (r.unit === "money" ? "money" : r.unit === "percent" ? "percent" : "other");

/** Whether one of our lines carries the vendor line's name (see the head of this file). */
export function sameLine(vendorName: string, row: Pick<VendorRow, "unit" | "money">, s: Pick<PayloadSeries, "label" | "met" | "unit" | "bd" | "sc">): boolean {
  if (unitClass(s.unit) !== rowClass(row)) return false;
  const want = new Set(nameWords(vendorName));
  if (!want.size) return false;
  const label = nameWords(s.label);
  if (!label.length || label.some((w) => !want.has(w))) return false;
  // A line named by its measure alone ("Total sales" in a table about one segment) says which segment only
  // through its table: too little to pair on, unless the vendor's name is the bare measure too.
  if (label.every((w) => MEASURE_WORDS.has(w)) && [...want].some((w) => !MEASURE_WORDS.has(w))) return false;
  const around = new Set([...label, ...nameWords(MEASURE[s.met] ?? ""), ...nameWords(s.bd ?? ""), ...nameWords(s.sc ?? "")]);
  for (const w of want) if (!around.has(w)) return false;
  return true;
}

export type DiffKind = "scale" | "sign" | "percent" | "value";
export interface Difference {
  freq: "q" | "y";
  /** our period end */
  end: string;
  vendor: number;
  ours: number;
  kind: DiffKind;
}
export interface LineDiff {
  table: string;
  vendor: string;
  ours: string;
  oursKey: string;
  compared: number;
  agree: number;
  differ: Difference[];
}
export interface CompanyDiff {
  ticker: string;
  vendorLines: number;
  paired: number;
  compared: number;
  agree: number;
  differ: number;
  lines: LineDiff[];
  /** vendor lines no line of ours carries the name of: "<table>: <name>" */
  unpaired: string[];
}

const DAY = 86400_000;
/** A fiscal period of ours and the vendor's are the same when their ends are at most ten days apart (52/53-week years). */
const nearest = (end: string, ends: string[]): string | null => {
  let best: string | null = null;
  let gap = 11 * DAY;
  for (const e of ends) {
    const g = Math.abs(Date.parse(e) - Date.parse(end));
    if (g < gap) [best, gap] = [e, g];
  }
  return best;
};
/** Equal for this list: the same, or within 0.5% (rounding to the printed scale). */
export function agrees(a: number, b: number): boolean {
  if (a === b) return true;
  const big = Math.max(Math.abs(a), Math.abs(b));
  return Math.abs(a - b) <= big * 0.005;
}
export function differenceKind(vendor: number, ours: number): DiffKind {
  if (vendor !== 0 && ours !== 0) {
    if (agrees(vendor, -ours)) return "sign";
    for (const k of [1e3, 1e6, 1e9]) if (agrees(vendor, ours * k) || agrees(vendor * k, ours)) return "scale";
    if (agrees(vendor, ours * 100) || agrees(vendor * 100, ours)) return "percent";
  }
  return "value";
}

/** One company's list. `payload` is its stored IR payload; held (suspect) figures are not compared. */
export function diffCompany(k: VendorKpis, payload: Pick<IrPayload, "series">): CompanyDiff {
  const out: CompanyDiff = { ticker: k.ticker, vendorLines: 0, paired: 0, compared: 0, agree: 0, differ: 0, lines: [], unpaired: [] };
  const seen = new Set<string>();
  for (const t of k.tables)
    for (const r of t.rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.vendorLines++;
      let best: LineDiff | null = null;
      for (const s of payload.series) {
        if (!sameLine(r.name, r, s)) continue;
        const line: LineDiff = { table: t.title, vendor: r.name, ours: s.label, oursKey: s.k, compared: 0, agree: 0, differ: [] };
        for (const freq of ["q", "y"] as const) {
          const cells = s[freq] ?? {};
          const ends = Object.keys(cells);
          const periods = freq === "q" ? k.quarters : k.years;
          periods.forEach((p, i) => {
            const v = r[freq][i];
            const end = v == null ? null : nearest(p.end, ends);
            const cell = end ? cells[end] : undefined;
            if (v == null || !end || !cell || cell.w) return;
            line.compared++;
            if (agrees(v, cell.v)) line.agree++;
            else line.differ.push({ freq, end, vendor: v, ours: cell.v, kind: differenceKind(v, cell.v) });
          });
        }
        // the line of ours that shares the most periods stands for the pair; then the one agreeing most
        if (line.compared && (!best || line.compared > best.compared || (line.compared === best.compared && line.agree > best.agree))) best = line;
      }
      if (!best) {
        out.unpaired.push(`${t.title}: ${r.name}`);
        continue;
      }
      out.paired++;
      out.compared += best.compared;
      out.agree += best.agree;
      out.differ += best.differ.length;
      out.lines.push(best);
    }
  return out;
}
