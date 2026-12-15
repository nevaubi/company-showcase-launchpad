// A data vendor's segment and KPI series (Fiscal.ai, stored under datasets/vendor/ by the collector), laid
// out for the IR data tab of a company whose own documents have given no figures yet. Pure: the server
// reader, the difference script and tests share it.
// These are the vendor's figures: no stored document, no filing and no cell stands behind them here, so
// they are never mixed into the IR payload, never checked, never exported as ours, and always shown
// under the vendor's name with the day they were retrieved.

export const VENDOR_KPI_DIR = "vendor/fiscal-ai/company__segments-and-kpis";
export const VENDOR_KPI_NAME = "Fiscal.ai";

export interface VendorKpiFile {
  provider?: string;
  capability?: string;
  fetchedAt?: string;
  pages?: {
    fetchedAt?: string;
    response?: {
      data?: {
        reportingCurrency?: string;
        currency?: string;
        metrics?: { metricId: string; metricName: string; metricType?: string; metricFormat?: string; isCurrency?: boolean }[];
        segmentGroups?: { title: string; metrics?: { metricId: string; isRollup?: boolean; rollupMetrics?: { metricId: string }[] }[] }[];
        data?: { periodType?: string; reportDate?: string; fiscalYear?: number; fiscalQuarter?: number; metricsValues?: Record<string, unknown> }[];
      };
    };
  }[];
}

/** money in full currency units; a count; a percentage in points; a ratio or per-unit amount (money when `money`) */
export type VendorUnit = "money" | "count" | "percent" | "ratio";
export interface VendorPeriod {
  /** period end, YYYY-MM-DD */
  end: string;
  fy: number | null;
  fq: number | null;
}
export interface VendorRow {
  id: string;
  name: string;
  kind: "segment" | "kpi";
  unit: VendorUnit;
  /** a per-unit amount in the reporting currency (revenue per seat mile, price per gallon) */
  money: boolean;
  /** a subtotal the vendor builds from the rows listed in `parts` */
  rollup: boolean;
  parts: string[];
  /** values in the vendor's units, aligned with `quarters` and `years`; null where the vendor gives none */
  q: (number | null)[];
  y: (number | null)[];
}
export interface VendorTable {
  title: string;
  rows: VendorRow[];
}
export interface VendorKpis {
  ticker: string;
  vendor: string;
  /** when the file was retrieved from the vendor */
  fetchedAt: string;
  currency: string;
  /** oldest first */
  quarters: VendorPeriod[];
  years: VendorPeriod[];
  tables: VendorTable[];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function unitOf(format: string | undefined, isCurrency: boolean): VendorUnit | null {
  if (format === "%") return "percent";
  if (format === "ratio") return "ratio";
  if (format === "number") return isCurrency ? "money" : "count";
  return null;
}

/**
 * The file as tables. Null when it is not this vendor's segment and KPI file, names no series or gives
 * no dated period. A metric of a format this reader does not know, a period without a date and a value
 * that is not a number are left out, never guessed. Rows keep the vendor's order and names.
 */
export function vendorKpis(ticker: string, file: VendorKpiFile | null | undefined): VendorKpis | null {
  if (!file || file.provider !== "fiscal-ai" || file.capability !== "company/segments-and-kpis") return null;
  const page = file.pages?.[0];
  const d = page?.response?.data;
  const fetchedAt = file.fetchedAt ?? page?.fetchedAt;
  if (!d || !fetchedAt || !d.metrics?.length || !d.data?.length || !d.segmentGroups?.length) return null;

  const periods = (type: string) => {
    const byEnd = new Map<string, NonNullable<typeof d.data>[number]>();
    for (const p of d.data ?? []) if (p.periodType === type && p.reportDate && DATE.test(p.reportDate) && !byEnd.has(p.reportDate)) byEnd.set(p.reportDate, p);
    return [...byEnd.values()].sort((a, b) => a.reportDate!.localeCompare(b.reportDate!));
  };
  const qs = periods("Quarterly");
  const ys = periods("Annual");
  const meta = new Map(d.metrics.map((m) => [m.metricId, m]));

  const tables: VendorTable[] = [];
  for (const g of d.segmentGroups) {
    const rows: VendorRow[] = [];
    const inGroup = new Set((g.metrics ?? []).map((m) => m.metricId));
    for (const gm of g.metrics ?? []) {
      const m = meta.get(gm.metricId);
      const unit = m && unitOf(m.metricFormat, !!m.isCurrency);
      if (!m || !unit || !m.metricName?.trim() || rows.some((r) => r.id === m.metricId)) continue;
      const q = qs.map((p) => num(p.metricsValues?.[m.metricId]));
      const y = ys.map((p) => num(p.metricsValues?.[m.metricId]));
      if (!q.some((v) => v != null) && !y.some((v) => v != null)) continue;
      const parts = gm.isRollup ? (gm.rollupMetrics ?? []).map((r) => r.metricId).filter((id) => inGroup.has(id) && id !== m.metricId) : [];
      rows.push({ id: m.metricId, name: m.metricName.trim(), kind: m.metricType === "KPI" ? "kpi" : "segment", unit, money: !!m.isCurrency, rollup: parts.length > 0, parts, q, y });
    }
    // a subtotal keeps only the parts that are rows here
    const ids = new Set(rows.map((r) => r.id));
    for (const r of rows) {
      r.parts = r.parts.filter((id) => ids.has(id));
      r.rollup = r.parts.length > 0;
    }
    if (rows.length && g.title?.trim()) tables.push({ title: g.title.trim(), rows });
  }
  if (!tables.length) return null;

  // drop periods no kept row has a value for
  const keep = (key: "q" | "y", n: number) => Array.from({ length: n }, (_, i) => tables.some((t) => t.rows.some((r) => r[key][i] != null)));
  const kq = keep("q", qs.length);
  const ky = keep("y", ys.length);
  for (const t of tables)
    for (const r of t.rows) {
      r.q = r.q.filter((_, i) => kq[i]);
      r.y = r.y.filter((_, i) => ky[i]);
    }
  const period = (p: (typeof qs)[number]): VendorPeriod => ({ end: p.reportDate!, fy: Number.isInteger(p.fiscalYear) ? p.fiscalYear! : null, fq: Number.isInteger(p.fiscalQuarter) ? p.fiscalQuarter! : null });
  const quarters = qs.filter((_, i) => kq[i]).map(period);
  const years = ys.filter((_, i) => ky[i]).map(period);
  if (!quarters.length && !years.length) return null;
  return { ticker, vendor: VENDOR_KPI_NAME, fetchedAt, currency: d.reportingCurrency || d.currency || "USD", quarters, years, tables };
}

export interface VendorScale {
  div: number;
  /** stated once beside the row name: "$M", "M", "%", "$" or "" */
  note: string;
  decimals: number;
}
const CUR: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", JPY: "¥", CAD: "C$" };
/**
 * One scale and one decimal convention for a row, from its largest figure: money and counts in
 * thousands, millions or billions; a percentage to one decimal; a ratio to two, or none when every
 * value is a whole number (a fleet count the vendor files as a ratio).
 */
export function vendorScale(row: Pick<VendorRow, "unit" | "money">, values: (number | null)[], currency = "USD"): VendorScale {
  const vs = values.filter((v): v is number => v != null);
  const sym = CUR[currency] ?? `${currency} `;
  if (row.unit === "percent") return { div: 1, note: "%", decimals: 1 };
  if (row.unit === "ratio") return { div: 1, note: row.money ? sym.trim() : "", decimals: vs.every((v) => Number.isInteger(v)) ? 0 : 2 };
  const max = Math.max(0, ...vs.map(Math.abs));
  const [div, word] = max >= 1e10 ? [1e9, "B"] : max >= 1e7 ? [1e6, "M"] : max >= 1e4 ? [1e3, "K"] : [1, ""];
  const whole = vs.every((v) => Number.isInteger(v / div));
  return { div, note: `${row.unit === "money" ? sym : ""}${word}`.trim(), decimals: div === 1 ? (whole ? 0 : 2) : div === 1e9 ? 2 : whole ? 0 : 1 };
}
/** A figure at its row's scale, with a true minus; an en dash where the vendor gives none. */
export function vendorFigure(v: number | null, s: VendorScale): string {
  if (v == null) return "–";
  const text = Math.abs(v / s.div).toLocaleString("en-US", { minimumFractionDigits: s.decimals, maximumFractionDigits: s.decimals });
  return v < 0 && Number(text.replace(/,/g, "")) !== 0 ? `−${text}` : text;
}
/** "Q3 FY26" or "FY26" from the vendor's fiscal labels; the month and year when it gives none. */
export function vendorHead(p: VendorPeriod, annual: boolean): string {
  const yy = p.fy != null ? String(p.fy).slice(-2).padStart(2, "0") : null;
  if (annual) return yy ? `FY${yy}` : p.end.slice(0, 4);
  return yy && p.fq ? `Q${p.fq} FY${yy}` : p.end.slice(0, 7);
}
