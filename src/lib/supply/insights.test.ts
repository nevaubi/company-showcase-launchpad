import { describe, expect, it } from "vitest";
import { focusGraph, nodeRisk, type ProLink, type RiskLink } from "./core";
import { alsoNamedBy, buildInsights, mapShape, otherTies, statedBy, tieGroups, tieWords } from "./insights";
import { displayName } from "./name-fit";

/* names are written as the map's cards write them */
const TSMC = displayName("TSMC", "TSM"), HPE = displayName("HPE", "HPE");

let seq = 0;
const L = (p: Partial<ProLink>): ProLink => ({
  id: `l${++seq}`, ticker: "NVDA", counterparty: "X", counterparty_ticker: null, counterparty_domain: null, relation: "supplier",
  detail: "", share_pct: null, quote: "q", accn: "a", doc: "d", form: "10-K", filed: "2026-02-01", regions: [], ...p,
});
const names = { NVDA: "NVIDIA", TSM: "TSMC", HPE: "HPE", AMD: "AMD", AAPL: "Apple", QCOM: "Qualcomm", MSFT: "Microsoft" };
const all: ProLink[] = [
  L({ counterparty: "TSMC", counterparty_ticker: "TSM", single_source: true, regions: ["Taiwan"] }),
  L({ ticker: "AMD", counterparty: "TSMC", counterparty_ticker: "TSM" }),
  L({ ticker: "AAPL", counterparty: "Taiwan Semiconductor", counterparty_ticker: "TSM" }),
  L({ ticker: "QCOM", counterparty: "TSMC", counterparty_ticker: "TSM", relation: "customer" }),
  L({ counterparty: "HPE", counterparty_ticker: "HPE", relation: "customer", share_pct: 12 }),
  L({ ticker: "HPE", counterparty: "NVIDIA", counterparty_ticker: "NVDA", relation: "supplier" }),
  L({ counterparty: "HPE", counterparty_ticker: "HPE", relation: "competitor" }),
  L({ counterparty: "Microsoft", counterparty_ticker: "MSFT", relation: "customer", filed: "2024-01-15" }),
  L({ counterparty: "Wistron", relation: "supplier" }),
];
const graph = focusGraph("NVDA", all, names);
const node = (key: string) => graph.find((n) => n.key === key)!;
const risks = Object.fromEntries(graph.map((n) => [n.key, nodeRisk(n.links as RiskLink[], {})]));
const input = { focus: "NVDA", focusName: "NVIDIA", graph, risks, all, exposure: [], today: "2026-12-15" };
const kinds = (xs: { kind: string }[]) => xs.map((x) => x.kind);

describe("supply insights", () => {
  it("finds the same company under another relation", () => {
    expect(otherTies(node("customer:HPE"), graph).map((n) => n.key)).toEqual(["competitor:HPE"]);
    expect(otherTies(node("supplier:TSM"), graph)).toEqual([]);
    expect(tieGroups(graph).map((g) => g.map((n) => n.relation))).toEqual([["customer", "competitor"]]);
  });

  it("says whose filings state a tie", () => {
    expect(statedBy(node("customer:HPE"), "NVDA")).toBe("both");
    expect(statedBy(node("supplier:TSM"), "NVDA")).toBe("own");
    expect(statedBy({ links: [L({ ticker: "HPE", counterparty_ticker: "NVDA" })] }, "NVDA")).toBe("theirs");
  });

  it("counts only other companies that name the same supplier as a supplier", () => {
    // AMD and Apple name TSMC a supplier; Qualcomm's row calls it a customer and is not counted
    expect(alsoNamedBy(node("supplier:TSM"), "NVDA", all)).toEqual(["AAPL", "AMD"]);
    expect(alsoNamedBy(node("customer:MSFT"), "NVDA", all)).toEqual([]);
    expect(alsoNamedBy(node("competitor:HPE"), "NVDA", all)).toEqual([]);
  });

  it("writes a line only where rows stand behind it, each naming its map nodes", () => {
    const out = buildInsights(input);
    expect(kinds(out)).toEqual(["share10", "sole", "hotspot", "both", "ties", "sharedSuppliers", "stale"]);
    expect(out.find((i) => i.kind === "share10")).toMatchObject({ headline: "1 name carries a stated share of 10% or more", flag: "concentration", bar: { part: 1, whole: graph.length }, names: [{ key: "customer:HPE", note: "12%" }] });
    const by = Object.fromEntries(out.map((i) => [i.kind, i]));
    expect(by.sole.headline).toBe("1 tie with sole-source wording");
    expect(by.sole.names).toEqual([{ key: "supplier:TSM", name: TSMC, relation: "supplier", note: "NVIDIA says so" }]);
    expect(by.sole.flag).toBe("single");
    expect(by.both.headline).toBe(`1 of ${graph.length} ties is stated by both companies' filings`);
    expect(by.ties.names[0]).toMatchObject({ key: "customer:HPE", note: "customer and competitor" });
    expect(by.sharedSuppliers.headline).toBe(`${TSMC} is also a named supplier of 2 other covered companies`);
    expect(by.hotspot.names.map((n) => n.note)).toEqual(["Taiwan"]);
    expect(by.stale.names.map((n) => n.key)).toEqual(["customer:MSFT"]);
  });

  it("gives one name's part of the dollars only when there are two names to compare", () => {
    const hpe = node("customer:HPE"), msft = node("customer:MSFT");
    expect(kinds(buildInsights({ ...input, exposure: [{ n: hpe, d: 5e9 }] }))).not.toContain("top");
    const top = buildInsights({ ...input, exposure: [{ n: hpe, d: 6e9 }, { n: msft, d: 2e9 }] })[0];
    expect(top.kind).toBe("top");
    expect(top.headline).toBe(`${HPE} is 75% of the $8.0B in stated or estimated exposure`);
    expect(top.names.map((n) => n.note)).toEqual(["$6.0B · 75%", "$2.0B · 25%"]);
  });

  it("draws the largest name's part of the dollars, then each other name's", () => {
    const top = buildInsights({ ...input, exposure: [{ n: node("customer:HPE"), d: 6e9 }, { n: node("customer:MSFT"), d: 2e9 }] })[0];
    expect(top.bar).toEqual({ part: 6e9, whole: 8e9 });
    expect(top.segments).toEqual([0.75, 0.25]);
  });

  it("names the place most sentences name only when two names share it, and never the United States", () => {
    const more: ProLink[] = [...all, L({ counterparty: "Foxconn", regions: ["Taiwan", "California"] }), L({ counterparty: "Samsung", regions: ["South Korea"] })];
    const g = focusGraph("NVDA", more, names);
    const r = Object.fromEntries(g.map((n) => [n.key, nodeRisk(n.links as RiskLink[], {})]));
    const line = buildInsights({ ...input, graph: g, risks: r, all: more }).find((i) => i.kind === "place")!;
    expect(line.headline).toBe("Taiwan is named in the sentences of 2 names, more than any other place outside the United States");
    expect(line.detail).toBe("Then South Korea (1). Countries and regions as the sentences write them; a state or a city counts toward its country.");
    expect(line.names.map((n) => n.name).sort()).toEqual([displayName("Foxconn", null), TSMC].sort());
    expect(line.bar).toEqual({ part: 2, whole: g.length });
    expect(kinds(buildInsights(input))).not.toContain("place");
    // a region stays a region: "Asia-Pacific" is counted under its own name, never as a country
    const apac: ProLink[] = [...all, L({ counterparty: "Foxconn", regions: ["Asia-Pacific"] }), L({ counterparty: "Samsung", regions: ["Asia-Pacific"] }), L({ counterparty: "Wistron", regions: ["Asia-Pacific", "Texas"] })];
    const ga = focusGraph("NVDA", apac, names);
    const ra = Object.fromEntries(ga.map((n) => [n.key, nodeRisk(n.links as RiskLink[], {})]));
    expect(buildInsights({ ...input, graph: ga, risks: ra, all: apac }).find((i) => i.kind === "place")!.headline).toBe("Asia-Pacific is named in the sentences of 3 names, more than any other place outside the United States");
  });

  it("lists the ties only the other company's filing states", () => {
    const more: ProLink[] = [...all, L({ ticker: "AMD", counterparty: "NVIDIA", counterparty_ticker: "NVDA", relation: "competitor" })];
    const g = focusGraph("NVDA", more, names);
    const r = Object.fromEntries(g.map((n) => [n.key, nodeRisk(n.links as RiskLink[], {})]));
    const line = buildInsights({ ...input, graph: g, risks: r, all: more }).find((i) => i.kind === "oneWay")!;
    expect(line.headline).toBe(`1 of ${g.length} ties is stated only by the other company's filing`);
    expect(line.names.map((n) => n.key)).toEqual(["competitor:AMD"]);
    expect(kinds(buildInsights(input))).not.toContain("oneWay");
  });

  it("puts the same company's other relations in words, for both map views", () => {
    const t = tieWords(graph);
    expect(t.get("customer:HPE")).toEqual({ keys: new Set(["competitor:HPE"]), words: "competitor" });
    expect(t.get("competitor:HPE")?.words).toBe("customer");
    expect(t.has("supplier:TSM")).toBe(false);
    const three = focusGraph("NVDA", [...all, L({ counterparty: "HPE", counterparty_ticker: "HPE", relation: "partner" })], names);
    expect(tieWords(three).get("customer:HPE")?.words).toBe("competitor and partner");
  });

  it("counts the make-up of the map", () => {
    const shape = mapShape(graph, risks, "NVDA", ["supplier", "customer", "partner", "competitor"]);
    expect(shape.total).toBe(graph.length);
    expect(shape.relations).toEqual([{ relation: "supplier", count: 2 }, { relation: "customer", count: 2 }, { relation: "competitor", count: 1 }]);
    expect(shape.stated).toEqual([{ by: "both", count: 1 }, { by: "own", count: 4 }]);
    expect(shape.flows).toBe(1);
    expect(shape.others).toBe(0);
  });

  it("says nothing about a company with no links", () => {
    expect(buildInsights({ ...input, graph: [], risks: {} })).toEqual([]);
  });
});
