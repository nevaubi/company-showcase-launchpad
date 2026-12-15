import { describe, expect, it } from "vitest";
import { focusGraph, nodeRisk, type ProLink, type RiskLink } from "./core";
import { alsoNamedBy, buildInsights, otherTies, statedBy, tieGroups } from "./insights";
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
    expect(kinds(out)).toEqual(["sole", "both", "ties", "sharedSuppliers", "hotspot", "stale"]);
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

  it("says nothing about a company with no links", () => {
    expect(buildInsights({ ...input, graph: [], risks: {} })).toEqual([]);
  });
});
