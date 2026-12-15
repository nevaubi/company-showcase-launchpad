import { describe, expect, it } from "vitest";
import { dropCovered, hitSource, searchText, snippetParts, snippetText, whoOf, type CoverDoc } from "./search";

describe("call search", () => {
  it("sends a trimmed one-line phrase and refuses an empty one", () => {
    expect(searchText("  gross \n margin  ")).toBe("gross margin");
    expect(searchText(" ")).toBeNull();
    expect(searchText("a")).toBeNull();
    expect(searchText('"%"')).toBeNull();
    expect(searchText("x".repeat(500))!.length).toBe(200);
  });
  it("splits an excerpt into plain and matched pieces without changing its words", () => {
    const s = "we saw [[tariff]] costs rise … and [[pricing]] held";
    expect(snippetParts(s)).toEqual([
      { text: "we saw ", hit: false },
      { text: "tariff", hit: true },
      { text: " costs rise … and ", hit: false },
      { text: "pricing", hit: true },
      { text: " held", hit: false },
    ]);
    expect(snippetText(s)).toBe("we saw tariff costs rise … and pricing held");
    expect(snippetParts("perhaps [[GLP]][[-1]] and [[data]] [[center]] demand").filter((p) => p.hit).map((p) => p.text)).toEqual(["GLP-1", "data center"]);
    expect(snippetParts("no marks [[ left open")).toEqual([{ text: "no marks [[ left open", hit: false }]);
  });
  it("keeps only the speaker filters it knows", () => {
    expect(whoOf("analyst")).toBe("analyst");
    expect(whoOf("operator")).toBe("all");
    expect(whoOf(undefined)).toBe("all");
  });
  it("drops a vendor hit for a period the company's own or a published copy covers", () => {
    const v = (id: string, ticker: string, date: string, fy: number, fq: number): [string, CoverDoc] => [id, { ticker, call_date: date, fiscal_year: fy, fiscal_quarter: fq, source_kind: "vendor" }];
    const vendor = new Map([v("v1", "HP", "2026-07-24", 2026, 3), v("v2", "HP", "2026-11-13", 2026, 4), v("v3", "AAL", "2026-07-24", 2026, 2), v("v4", "HP", "2026-02-05", 2026, 1)]);
    const own: CoverDoc[] = [
      { ticker: "HP", call_date: "2026-07-23", fiscal_year: 2026, fiscal_quarter: 3, source_kind: "issuer" },
      // same call under another fiscal label, two days apart
      { ticker: "HP", call_date: "2026-02-03", fiscal_year: 2025, fiscal_quarter: 4, source_kind: "published" },
    ];
    const hit = (callId: string, ticker: string, sourceKind = "vendor") => ({ callId, ticker, sourceKind });
    const kept = dropCovered([hit("v1", "HP"), hit("v2", "HP"), hit("v3", "AAL"), hit("v4", "HP"), hit("o1", "HP", "issuer"), hit("gone", "HP")], vendor, own);
    expect(kept.map((h) => h.callId)).toEqual(["v2", "v3", "o1"]);
  });
  it("names a vendor as a vendor", () => {
    expect(hitSource({ sourceKind: "vendor", sourceName: "Fiscal.ai", kind: "transcript" })).toBe("Transcript from Fiscal.ai");
    expect(hitSource({ sourceKind: "issuer", sourceName: "Company source", kind: "remarks" })).toBe("Company's prepared remarks");
    expect(hitSource({ sourceKind: "published", sourceName: "The Motley Fool", kind: "transcript" })).toBe("The Motley Fool");
  });
});
