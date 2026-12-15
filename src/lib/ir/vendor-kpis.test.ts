import { describe, expect, it } from "vitest";
import { vendorFigure, vendorHead, vendorKpis, vendorScale, type VendorKpiFile } from "./vendor-kpis";

const metric = (id: string, name: string, type = "Segment", format = "number", isCurrency = true) => ({ metricId: id, metricName: name, metricType: type, metricFormat: format, isCurrency });
const period = (type: string, end: string, fy: number, fq: number, values: Record<string, unknown>) => ({ periodType: type, reportDate: end, fiscalYear: fy, fiscalQuarter: fq, metricsValues: values });
function file(over: Partial<NonNullable<NonNullable<VendorKpiFile["pages"]>[number]["response"]>["data"]> = {}): VendorKpiFile {
  return {
    provider: "fiscal-ai",
    capability: "company/segments-and-kpis",
    fetchedAt: "2026-11-19T08:35:43.096Z",
    pages: [
      {
        response: {
          data: {
            reportingCurrency: "USD",
            metrics: [metric("a", "Domestic Passenger Revenue"), metric("b", "Atlantic Passenger Revenue"), metric("t", "Passenger Revenue"), metric("lf", "Passenger Load Factor", "KPI", "%", false), metric("y", "Yield (Cents)", "KPI", "ratio", false), metric("x", "Odd", "KPI", "text", false), metric("e", "Never reported")],
            segmentGroups: [
              { title: "Revenue by Geography", metrics: [{ metricId: "a" }, { metricId: "b" }, { metricId: "t", isRollup: true, rollupMetrics: [{ metricId: "a" }, { metricId: "b" }, { metricId: "gone" }] }, { metricId: "e" }] },
              { title: "Key Performance Indicators", metrics: [{ metricId: "lf" }, { metricId: "y" }, { metricId: "x" }] },
              { title: "Empty", metrics: [{ metricId: "e" }] },
            ],
            data: [
              period("Quarterly", "2026-09-30", 2026, 3, { a: 10489000000, b: 2438000000, t: 12927000000, lf: 83.4, y: 22.15, x: "n/a" }),
              period("Annual", "2025-12-31", 2025, 4, { a: 39000000000, lf: 82.1 }),
              period("Quarterly", "2026-06-30", 2026, 2, { a: 10100000000, b: "2,300", lf: 84.0 }),
              period("Quarterly", "2019-03-31", 2019, 1, {}),
              period("Quarterly", "not a date", 2026, 1, { a: 1 }),
              period("LTM", "2026-09-30", 2026, 3, { a: 5 }),
            ],
            ...over,
          },
        },
      },
    ],
  };
}

describe("vendor segments and KPIs", () => {
  it("lays the file out as the vendor's tables, oldest period first, in the vendor's order and names", () => {
    const k = vendorKpis("AAL", file())!;
    expect(k.vendor).toBe("Fiscal.ai");
    expect(k.fetchedAt).toBe("2026-11-19T08:35:43.096Z");
    expect(k.quarters.map((p) => p.end)).toEqual(["2026-06-30", "2026-09-30"]);
    expect(k.years.map((p) => p.end)).toEqual(["2025-12-31"]);
    expect(k.tables.map((t) => t.title)).toEqual(["Revenue by Geography", "Key Performance Indicators"]);
    const [geo, kpi] = k.tables;
    expect(geo!.rows.map((r) => r.name)).toEqual(["Domestic Passenger Revenue", "Atlantic Passenger Revenue", "Passenger Revenue"]);
    expect(geo!.rows[0]).toMatchObject({ unit: "money", kind: "segment", q: [10100000000, 10489000000], y: [39000000000], rollup: false });
    // a value that is not a number is left empty, never parsed
    expect(geo!.rows[1]!.q).toEqual([null, 2438000000]);
    // a subtotal keeps only the parts that are rows of its table
    expect(geo!.rows[2]).toMatchObject({ rollup: true, parts: ["a", "b"] });
    expect(kpi!.rows.map((r) => [r.name, r.unit, r.kind])).toEqual([
      ["Passenger Load Factor", "percent", "kpi"],
      ["Yield (Cents)", "ratio", "kpi"],
    ]);
  });
  it("refuses a file that is not this vendor's segment and KPI file, or holds nothing", () => {
    expect(vendorKpis("AAL", { ...file(), provider: "eodhd" })).toBeNull();
    expect(vendorKpis("AAL", { ...file(), capability: "financials/income-statement" })).toBeNull();
    expect(vendorKpis("AAL", { ...file(), fetchedAt: undefined })).toBeNull();
    expect(vendorKpis("AAL", file({ data: [] }))).toBeNull();
    expect(vendorKpis("AAL", file({ data: [period("Quarterly", "2026-09-30", 2026, 3, { x: 4 })] }))).toBeNull();
    expect(vendorKpis("AAL", null)).toBeNull();
  });
  it("gives each row one scale and one decimal convention", () => {
    const money = { unit: "money" as const, money: true };
    expect(vendorScale(money, [10489000000, 2438000000])).toEqual({ div: 1e9, note: "$B", decimals: 2 });
    expect(vendorScale(money, [274000000, 355000000])).toEqual({ div: 1e6, note: "$M", decimals: 0 });
    expect(vendorScale(money, [274500000, null])).toEqual({ div: 1e6, note: "$M", decimals: 1 });
    expect(vendorScale({ unit: "count", money: false }, [67265000000])).toEqual({ div: 1e9, note: "B", decimals: 2 });
    expect(vendorScale({ unit: "count", money: false }, [1624, 1490])).toEqual({ div: 1, note: "", decimals: 0 });
    expect(vendorScale({ unit: "percent", money: false }, [83.4])).toEqual({ div: 1, note: "%", decimals: 1 });
    expect(vendorScale({ unit: "ratio", money: false }, [22.15, 18])).toEqual({ div: 1, note: "", decimals: 2 });
    expect(vendorScale({ unit: "ratio", money: false }, [1624, 1490])).toEqual({ div: 1, note: "", decimals: 0 });
    expect(vendorScale({ unit: "ratio", money: true }, [3.85])).toEqual({ div: 1, note: "$", decimals: 2 });
  });
  it("writes figures with a true minus and a dash for a period the vendor leaves empty", () => {
    const s = { div: 1e6, note: "$M", decimals: 0 };
    expect(vendorFigure(1161000000, s)).toBe("1,161");
    expect(vendorFigure(-355000000, s)).toBe("−355");
    expect(vendorFigure(-100000, s)).toBe("0");
    expect(vendorFigure(null, s)).toBe("–");
    expect(vendorHead({ end: "2026-09-30", fy: 2026, fq: 3 }, false)).toBe("Q3 FY26");
    expect(vendorHead({ end: "2025-12-31", fy: 2025, fq: 4 }, true)).toBe("FY25");
    expect(vendorHead({ end: "2026-09-30", fy: null, fq: null }, false)).toBe("2026-09");
  });
});
