import { describe, expect, it } from "vitest";
import { fromStored, storedRef, vendorCall, type VendorPage } from "./stored";
import { mergeCalls } from "./archive";
import type { TranscriptRef } from "./parse";

const page = (over: Partial<NonNullable<NonNullable<VendorPage["response"]>["data"]>> = {}): VendorPage => ({
  fetchedAt: "2026-11-20T00:51:17.669Z",
  response: {
    data: {
      event: { eventKey: "q4-2026", fiscalYear: 2026, fiscalQuarter: 4, eventDate: "2026-11-19" },
      speakers: [
        { speaker: 0, label: "Operator", name: null, role: "Operator", company: null, speakerType: "operator" },
        { speaker: 1, label: "Trey Adams", name: "Trey Adams", role: "President and Chief Executive Officer", company: "Helmerich & Payne, Inc.", speakerType: "company_management" },
        { speaker: 2, label: "Eddie Kim", name: "Eddie Kim", role: "Analyst", company: "Barclays", speakerType: "analyst" },
        { speaker: 3, label: "Speaker 3", name: null, role: null, company: null, speakerType: "unknown" },
      ],
      transcript: {
        paragraphs: [
          { text: "Good day and welcome.", start: 1, speaker: 0 },
          { text: "Thanks. Revenue was $1.0 billion.", start: 40, speaker: 1 },
          { text: "Margins  held.", start: 60, speaker: 1 },
          { text: "We now take questions.", start: 100, speaker: 0 },
          { text: "How do margins trend?", start: 110, speaker: 2 },
          { text: "They hold.", start: 120, speaker: 1 },
          { text: "That concludes the call.", start: 500, speaker: 0 },
          { text: "Bye.", start: 505, speaker: 3 },
        ],
      },
      sections: [{ sectionType: "qa", start: 100, end: 200 }],
      ...over,
    },
  },
});

describe("vendor call from a stored transcript file", () => {
  const call = vendorCall("HP", "Helmerich & Payne", page())!;

  it("is recorded as the vendor's copy, with the vendor's own event date and fiscal quarter", () => {
    expect(call.doc).toMatchObject({
      call_id: "vendor:HP:q4-2026", ticker: "HP", call_date: "2026-11-19", fiscal_label: "Q4 2026", fiscal_year: 2026, fiscal_quarter: 4,
      kind: "transcript", source_kind: "vendor", source_name: "Fiscal.ai", source_url: "vendor-call://fiscal-ai/HP/q4-2026",
      version: "2026-11-20T00:51:17.669Z", title: "Helmerich & Payne Q4 2026 earnings call", has_qa: true,
    });
  });

  it("makes one turn of a speaker's consecutive paragraphs and keeps the paragraphs", () => {
    expect(call.passages.map((p) => p.speaker)).toEqual(["Operator", "Trey Adams", "Operator", "Eddie Kim", "Trey Adams", "Operator", "Speaker 3"]);
    expect(call.passages[1].text).toBe("Thanks. Revenue was $1.0 billion.\n\nMargins held.");
    expect(call.passages[1].words).toBe(7);
    expect(call.doc.turns).toBe(7);
    expect(call.doc.words).toBe(call.passages.reduce((n, p) => n + p.words, 0));
  });

  it("starts the question section where the file marks it and keeps closing remarks in it", () => {
    expect(call.passages.map((p) => p.section)).toEqual(["prepared", "prepared", "qa", "qa", "qa", "qa", "qa"]);
  });

  it("takes who a speaker is from the file and never guesses", () => {
    expect(call.passages[0]).toMatchObject({ speaker_kind: "operator", role: null, firm: null });
    expect(call.passages[1]).toMatchObject({ speaker_kind: "management", role: "President and Chief Executive Officer", firm: null });
    expect(call.passages[3]).toMatchObject({ speaker_kind: "analyst", role: "Analyst", firm: "Barclays" });
    expect(call.passages[6]).toMatchObject({ speaker_kind: "unidentified", speaker: "Speaker 3" });
  });

  it("gives nothing for a page without a dated fiscal quarter or without text", () => {
    expect(vendorCall("HP", "H&P", page({ event: { eventKey: "q4-2026", fiscalYear: 2026, fiscalQuarter: 4 } }))).toBeNull();
    expect(vendorCall("HP", "H&P", page({ event: { eventKey: "x", eventDate: "2026-11-19" } }))).toBeNull();
    expect(vendorCall("HP", "H&P", page({ transcript: { paragraphs: [] } }))).toBeNull();
    expect(vendorCall("HP", "H&P", { response: page().response })).toBeNull();
  });

  it("reads back from the tables as the same call, named as the vendor's", () => {
    const t = fromStored(call.doc, call.passages, "Helmerich & Payne")!;
    expect(t.source).toBe("Fiscal.ai");
    expect(t.stored).toEqual({ id: "vendor:HP:q4-2026", source: "Fiscal.ai", kind: "vendor" });
    expect(t.archiveKind).toBeUndefined();
    expect(t.turns).toHaveLength(7);
    expect(t.qaStart).toBe(2);
    expect(t.speakers.find((s) => s.name === "Trey Adams")).toMatchObject({ turns: 2, kind: "management" });
  });

  it("refuses turns that are not the complete ordered set", () => {
    expect(fromStored(call.doc, call.passages.slice(1), "H&P")).toBeNull();
    expect(fromStored(call.doc, call.passages.map((p, i) => (i === 3 ? { ...p, seq: 9 } : p)), "H&P")).toBeNull();
  });
});

describe("a vendor call in the company's call list", () => {
  const vendor = storedRef(vendorCall("HP", "Helmerich & Payne", page())!.doc)!;
  const own = (over: Partial<TranscriptRef>): TranscriptRef => ({ url: "https://ir.example.com/q4", quarter: "Q4 2026", fq: 4, fy: 2026, date: "2026-11-19", archiveKind: "transcript", ...over });

  it("fills a quarter nobody else has", () => {
    const list = mergeCalls([own({ url: "https://ir.example.com/q3", quarter: "Q3 2026", fq: 3, date: "2026-08-06" })], [vendor]);
    expect(list.map((c) => c.quarter)).toEqual(["Q4 2026", "Q3 2026"]);
    expect(list[0].stored?.kind).toBe("vendor");
  });

  it("gives way to the company's own transcript and to a published one for the same quarter", () => {
    expect(mergeCalls([own({})], [vendor]).map((c) => c.url)).toEqual(["https://ir.example.com/q4"]);
    expect(mergeCalls([], [own({ url: "https://www.fool.com/x", archiveKind: undefined }), vendor]).map((c) => c.url)).toEqual(["https://www.fool.com/x"]);
  });

  it("stands in for prepared remarks alone, which are not the full call", () => {
    expect(mergeCalls([own({ archiveKind: "remarks" })], [vendor])[0].stored?.kind).toBe("vendor");
  });

  it("is one call with the company's copy when only the fiscal label differs", () => {
    const list = mergeCalls([own({ quarter: "Q4 2027", fy: 2027, date: "2026-11-18" })], [vendor]);
    expect(list.map((c) => c.url)).toEqual(["https://ir.example.com/q4"]);
  });
});
