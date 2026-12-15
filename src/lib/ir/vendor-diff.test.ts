import { describe, expect, it } from "vitest";
import { agrees, diffCompany, differenceKind, nameWords, sameLine } from "./vendor-diff";
import type { PayloadSeries } from "./payload";
import type { VendorKpis, VendorRow } from "./vendor-kpis";

const s = (label: string, met: string, unit: string, bd: string, q: Record<string, number> = {}, y: Record<string, number> = {}, k = label + met + bd): PayloadSeries =>
  ({ k, cat: "segment", met, label, parent: null, total: false, unit, bd, q: Object.fromEntries(Object.entries(q).map(([e, v]) => [e, { v }])), y: Object.fromEntries(Object.entries(y).map(([e, v]) => [e, { v }])) }) as PayloadSeries;
const money = { unit: "money" as const, money: true };

describe("vendor difference list", () => {
  it("reads a name as its words, synonyms folded and notes dropped", () => {
    expect(nameWords("Domestic — Passenger revenue (dollars in millions)")).toEqual(["domestic", "passenger", "revenue"]);
    expect(nameWords("Total net sales")).toEqual(["net", "revenue"]);
    expect(nameWords("Americas Operating Income")).toEqual(["americas", "operating", "income"]);
    expect(nameWords("U.S. Revenue")).toEqual(["us", "revenue"]);
  });
  it("pairs lines on their names only", () => {
    // our short label under a revenue table carries the vendor's "… Revenue"
    expect(sameLine("Greater China Revenue", money, s("Greater China", "revenue", "usd", "Net sales by reportable segment"))).toBe(true);
    expect(sameLine("Domestic Passenger Revenue", money, s("Domestic — Passenger revenue (dollars in millions)", "revenue", "usd", "Passenger revenue by geography"))).toBe(true);
    // another measure of the same segment is not the line
    expect(sameLine("Greater China Revenue", money, s("Greater China", "operating_income", "usd", "Operating income by segment"))).toBe(false);
    expect(sameLine("Greater China Revenue", money, s("Greater China — Selling and marketing", "expense", "usd", "Selling and marketing by segment"))).toBe(false);
    // a regional line is not the company-wide one
    expect(sameLine("Passenger Load Factor", { unit: "percent", money: false }, s("Atlantic — Passenger load factor", "other", "pct", "Passenger metrics by region"))).toBe(false);
    expect(sameLine("Passenger Load Factor", { unit: "percent", money: false }, s("Passenger load factor", "other", "pct", "Operating statistics"))).toBe(true);
    // a total named by its measure alone, in a table about one segment, is not paired by its table's name
    expect(sameLine("Engine Revenue", money, s("Total sales", "revenue", "usd", "Engine segment"))).toBe(false);
    expect(sameLine("Revenue", money, s("Total sales", "revenue", "usd", "Consolidated"))).toBe(true);
    // money is never paired with a count
    expect(sameLine("Cargo Revenue", money, s("Cargo", "revenue", "count", "Operating revenues"))).toBe(false);
  });
  it("calls figures equal within half a percent and names how others differ", () => {
    expect(agrees(10489000000, 10489000000)).toBe(true);
    expect(agrees(1161000000, 1160000000)).toBe(true);
    expect(agrees(1161000000, 1100000000)).toBe(false);
    expect(differenceKind(274000000, 274000)).toBe("scale");
    expect(differenceKind(-355000000, 355000000)).toBe("sign");
    expect(differenceKind(83.4, 0.834)).toBe("percent");
    expect(differenceKind(100, 140)).toBe("value");
  });
  it("lists agreeing and differing periods of each paired line, and the vendor lines we have no line for", () => {
    const row = (id: string, name: string, q: (number | null)[], y: (number | null)[] = []): VendorRow => ({ id, name, kind: "segment", unit: "money", money: true, rollup: false, parts: [], q, y });
    const k: VendorKpis = {
      ticker: "AAPL", vendor: "Fiscal.ai", fetchedAt: "2026-11-19T00:00:00Z", currency: "USD",
      quarters: [{ end: "2026-06-30", fy: 2026, fq: 3 }, { end: "2026-09-30", fy: 2026, fq: 4 }],
      years: [{ end: "2026-09-30", fy: 2026, fq: 4 }],
      tables: [{ title: "Revenue", rows: [row("i", "iPhone Revenue", [54252000000, 57000000000], [220000000000]), row("m", "Mac Revenue", [10352000, null]), row("v", "Vision Revenue", [1, 2])] }],
    };
    const d = diffCompany(k, {
      series: [
        // fiscal quarter ends a few days before the vendor's month ends
        s("iPhone", "revenue", "usd", "Net sales by category", { "2026-06-27": 54252000000, "2026-09-26": 57583000000 }, { "2026-09-26": 220000000000 }),
        s("iPhone", "revenue", "usd", "Net sales by category (older)", { "2026-06-27": 1 }, {}, "old"),
        s("Mac", "revenue", "usd", "Net sales by category", { "2026-06-27": 10352000000 }),
        { ...s("Mac", "revenue", "usd", "Held", { "2026-06-27": 5, "2026-09-26": 5 }), q: { "2026-06-27": { v: 5, w: "suspect" }, "2026-09-26": { v: 5, w: "suspect" } } } as PayloadSeries,
      ],
    });
    expect(d).toMatchObject({ vendorLines: 3, paired: 2, compared: 4, agree: 2, differ: 2, unpaired: ["Revenue: Vision Revenue"] });
    expect(d.lines[0]).toMatchObject({ vendor: "iPhone Revenue", ours: "iPhone", compared: 3, agree: 2 });
    expect(d.lines[0]!.differ).toEqual([{ freq: "q", end: "2026-09-26", vendor: 57000000000, ours: 57583000000, kind: "value" }]);
    expect(d.lines[1]!.differ).toEqual([{ freq: "q", end: "2026-06-27", vendor: 10352000, ours: 10352000000, kind: "scale" }]);
  });
});
