// A data vendor's segments and KPIs on the IR data tab, for a company whose own documents have given
// no figures yet. Always under the vendor's name: these figures open no stored document and carry no
// check, and the panel says so. Typography and rhythm follow typography.ts.
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { IrPanel } from "@/components/ir/panel";
import { IR } from "@/components/ir/typography";
import { getVendorKpis } from "@/lib/ir.functions";
import { vendorFigure, vendorHead, vendorScale, type VendorKpis, type VendorTable } from "@/lib/ir/vendor-kpis";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export type VendorFreq = "q" | "y";

export function IrVendorKpis({ ticker, freq, onFreq }: { ticker: string; freq: VendorFreq; onFreq: (f: VendorFreq) => void }) {
  const fn = useServerFn(getVendorKpis);
  const q = useQuery({ queryKey: ["ir-vendor-kpis", ticker], queryFn: () => fn({ data: { ticker } }), staleTime: 6 * 3600_000 });
  const k = q.data?.kpis;
  // Nothing stored, or the read failed: the page's own "no figures yet" panel already says where things stand.
  if (!k) return null;
  const has = { q: k.quarters.length > 0, y: k.years.length > 0 };
  const shown: VendorFreq = has[freq] ? freq : has.q ? "q" : "y";
  const day = fmtDate(k.fetchedAt.slice(0, 10), { month: "short", day: "numeric", year: "numeric" });
  return (
    <IrPanel
      section="Vendor segments and KPIs"
      title={`Segments and KPIs from ${k.vendor}`}
      subtitle={`A data vendor's figures, as retrieved on ${day}`}
      actions={
        has.q && has.y ? (
          <div className="flex rounded-md border p-0.5" role="group" aria-label="Vendor figures by">
            {(["q", "y"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={shown === f}
                onClick={() => onFreq(f)}
                className={cn("h-6 rounded px-2 text-[11px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", shown === f ? "bg-ink text-ink-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {f === "q" ? "Quarterly" : "Annual"}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      <p className={cn("border-b px-4 py-2", IR.caption)}>
        These figures are {k.vendor}'s, not read from this company's documents by FiledUnder. They are shown as the vendor gives them: not checked against the company's filings, and they do not open a source page. They stand in until the company's own releases have been read.
      </p>
      <div className="grid grid-cols-1 gap-6 py-4">
        {k.tables.map((t, i) => (
          <Table key={`${i}:${t.title}`} k={k} t={t} freq={shown} />
        ))}
      </div>
    </IrPanel>
  );
}

function Table({ k, t, freq }: { k: VendorKpis; t: VendorTable; freq: VendorFreq }) {
  const annual = freq === "y";
  const periods = annual ? k.years : k.quarters;
  const rows = t.rows.filter((r) => r[freq].some((v) => v != null));
  // only periods this table has a figure for, so a table that starts later has no run of empty columns
  const first = periods.findIndex((_, i) => rows.some((r) => r[freq][i] != null));
  const cols = first < 0 ? [] : periods.map((p, i) => ({ p, i })).slice(first);
  const part = new Set(rows.flatMap((r) => (r.rollup ? r.parts : [])));
  const wrap = useRef<HTMLDivElement>(null);
  // Newest periods are on the right: open there. Sideways only, the page does not move.
  useEffect(() => {
    const el = wrap.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [freq, cols.length]);
  if (!rows.length || !cols.length) return null;
  return (
    <section className="min-w-0" aria-label={`${t.title}, from ${k.vendor}`}>
      <h3 className={cn("px-4 pb-3", IR.group)}>
        {t.title} <span className={cn("font-normal", IR.caption)}>· {k.vendor}</span>
      </h3>
      <div ref={wrap} className="overflow-x-auto scrollbar-thin">
        <table className="w-max min-w-full border-collapse">
          <thead>
            <tr className="border-y">
              <th scope="col" className={cn("sticky left-0 z-10 w-44 min-w-44 max-w-44 bg-card px-4 py-1 text-left font-normal sm:w-80 sm:min-w-80 sm:max-w-80", IR.caption)}>
                {annual ? "Fiscal year" : "Fiscal quarter"}
              </th>
              {cols.map(({ p }) => (
                <th key={p.end} scope="col" title={`Period ending ${p.end}`} className={cn("px-3 py-1 font-normal", IR.num, IR.caption)}>
                  <span className="block font-medium text-foreground">{vendorHead(p, annual)}</span>
                  <span className="block">{new Date(`${p.end}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const s = vendorScale(r, r[freq], k.currency);
              return (
                <tr key={r.id} className={cn("group border-b border-border/50 hover:bg-secondary/40", r.rollup && "border-t border-t-border")}>
                  <th scope="row" className={cn("sticky left-0 z-10 w-44 min-w-44 max-w-44 bg-card py-1 pr-3 text-left font-normal group-hover:bg-secondary sm:w-80 sm:min-w-80 sm:max-w-80", IR.row, r.rollup && IR.total)} style={{ paddingLeft: 16 + (part.has(r.id) ? 16 : 0) }}>
                    {r.name}
                    {s.note && <span className={cn("ml-1.5 font-normal whitespace-nowrap", IR.caption)}>{s.note}</span>}
                  </th>
                  {cols.map(({ p, i }) => {
                    const v = r[freq][i] ?? null;
                    return (
                      <td key={p.end} className={cn("px-3 py-1", IR.row, IR.num, r.rollup && IR.total, v == null && IR.missing)}>
                        {vendorFigure(v, s)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
