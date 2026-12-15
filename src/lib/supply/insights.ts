// What stands out about a company's supply chain, read from the same filing links the map draws. Pure: every line here is a
// count or a share of rows the page already holds, and names the map nodes it rests on, so each can be opened. Nothing is
// scored or forecast, and a line with nothing behind it is not written.
import { fmtCompactUsd, fmtDate } from "@/lib/format";
import { freshness } from "./analytics";
import { copies, tickerIndex, type GraphNode, type NodeRisk, type Relation, type RiskLink, type SupplyLink } from "./core";
import { entityKey } from "./entity";
import { counterpartyKey } from "./identity";
import { displayName } from "./name-fit";
import type { SupplyOverlay } from "./url-state";

type Named = Pick<GraphNode, "name" | "ticker">;
/** One company however the map lists it: its ticker, else its name without corporate suffixes. */
const idOf = (n: Named): string => (n.ticker ? n.ticker.toUpperCase() : entityKey(n.name, null));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The same company's other places on the map: a supplier that is also a partner, a customer that also competes. */
export function otherTies(node: Named & Pick<GraphNode, "key">, graph: GraphNode[]): GraphNode[] {
  const id = idOf(node);
  return graph.filter((n) => n.key !== node.key && idOf(n) === id);
}

/** Companies the map lists under more than one relation, each group in map order. */
export function tieGroups(graph: GraphNode[]): GraphNode[][] {
  const by = new Map<string, GraphNode[]>();
  for (const n of graph) by.set(idOf(n), [...(by.get(idOf(n)) ?? []), n]);
  return [...by.values()].filter((g) => g.length > 1);
}

/** Whose filings state a tie: the company's own, the counterparty's, or both (each names the other, relations mirrored). */
export type StatedBy = "both" | "own" | "theirs";
export function statedBy(node: Pick<GraphNode, "links">, focus: string): StatedBy {
  const f = focus.toUpperCase();
  const own = node.links.some((l) => l.ticker === f);
  const theirs = node.links.some((l) => l.ticker !== f);
  return own && theirs ? "both" : own ? "own" : "theirs";
}

const namerCache = new WeakMap<object, Map<string, Set<string>>>();
/** Per map key ("supplier:TSM"), the companies whose own filings name that counterparty under that relation. */
function namers(all: SupplyLink[]): Map<string, Set<string>> {
  let m = namerCache.get(all);
  if (m) return m;
  m = new Map();
  const index = tickerIndex(all);
  for (const l of all) {
    const k = `${l.relation}:${counterpartyKey(l, index)}`;
    const s = m.get(k) ?? new Set<string>();
    s.add(l.ticker);
    m.set(k, s);
  }
  namerCache.set(all, m);
  return m;
}

/**
 * Other covered companies whose own filings name this supplier as their supplier too (or this customer as their customer),
 * by ticker. Only what those filings state: a company that buys from it without naming it is not counted.
 */
export function alsoNamedBy(node: Pick<GraphNode, "key" | "relation" | "ticker">, focus: string, all: SupplyLink[]): string[] {
  if (node.relation !== "supplier" && node.relation !== "customer") return [];
  const f = focus.toUpperCase();
  return [...(namers(all).get(node.key) ?? [])].filter((t) => t !== f && t !== node.ticker).sort();
}

export type InsightKind = "top" | "sole" | "both" | "ties" | "sharedSuppliers" | "sharedCustomers" | "hotspot" | "stale";
export interface InsightName { key: string; name: string; relation: Relation; note: string | null }
export interface Insight {
  kind: InsightKind;
  headline: string;
  detail: string;
  /** the map names the line rests on, most telling first */
  names: InsightName[];
  /** the map flag that marks the same names, when there is one */
  flag: Exclude<SupplyOverlay, "none"> | null;
}

export interface InsightInput {
  focus: string;
  focusName: string;
  graph: GraphNode[];
  risks: Record<string, NodeRisk | undefined>;
  all: SupplyLink[];
  /** each name once at its stated or estimated dollars, largest first (`exposureSummary`) */
  exposure: { n: GraphNode; d: number }[];
  today: string;
}

/** The name as the map's cards write it: a covered company's short name, else the filing's name without its legal tail. */
const short = (n: Named): string => displayName(n.name, n.ticker);
const named = (n: GraphNode, note: string | null = null): InsightName => ({ key: n.key, name: short(n), relation: n.relation as Relation, note });
const pct = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`;

export function buildInsights({ focus, focusName, graph, risks, all, exposure, today }: InsightInput): Insight[] {
  const out: Insight[] = [];
  const f = focus.toUpperCase();

  /* how much of the dollars one name carries: only when there are at least two names to compare */
  const total = exposure.reduce((t, x) => t + x.d, 0);
  if (exposure.length >= 2 && total > 0) {
    const top = exposure[0];
    const three = exposure.slice(0, 3).reduce((t, x) => t + x.d, 0);
    out.push({
      kind: "top",
      headline: `${short(top.n)} is ${pct(top.d, total)} of the ${fmtCompactUsd(total)} in stated or estimated exposure`,
      detail: `Each name once, at its largest stated flow or a stated share × SEC revenue.${exposure.length > 3 ? ` The three largest make up ${pct(three, total)}.` : ""}`,
      names: exposure.map((x) => named(x.n, `${fmtCompactUsd(x.d)} · ${pct(x.d, total)}`)),
      flag: "dollars",
    });
  }

  const sole = graph.filter((n) => risks[n.key]?.singleSource);
  if (sole.length) {
    out.push({
      kind: "sole",
      headline: `${plural(sole.length, "tie")} with sole-source wording`,
      detail: "Sentences that say sole, single, only or exclusive source, in either direction.",
      names: sole.map((n) => {
        const own = (n.links as RiskLink[]).some((l) => l.ticker === f && copies(l).some((c) => !!c.single_source));
        return named(n, own ? `${focusName} says so` : `${n.ticker ?? short(n)} says so`);
      }),
      flag: "single",
    });
  }

  const both = graph.filter((n) => statedBy(n, f) === "both");
  if (both.length) {
    out.push({
      kind: "both",
      headline: `${both.length} of ${plural(graph.length, "tie")} ${both.length === 1 ? "is" : "are"} stated by both companies' filings`,
      detail: `${focusName}'s filing and the other company's filing each name the other, with the relation mirrored.`,
      names: both.map((n) => named(n)),
      flag: null,
    });
  }

  const groups = tieGroups(graph);
  if (groups.length) {
    out.push({
      kind: "ties",
      headline: `${plural(groups.length, "company is", "companies are")} tied to ${focusName} in more than one way`,
      detail: "The same company sits under several relations, each with its own filing sentences.",
      names: [...groups].sort((a, b) => b.length - a.length).map((g) => named(g[0], list(g.map((n) => n.relation as string)))),
      flag: null,
    });
  }

  for (const [kind, relation, word] of [["sharedSuppliers", "supplier", "supplier"], ["sharedCustomers", "customer", "customer"]] as const) {
    const shared = graph.filter((n) => n.relation === relation).map((n) => ({ n, by: alsoNamedBy(n, f, all) })).filter((x) => x.by.length >= 2).sort((a, b) => b.by.length - a.by.length || a.n.name.localeCompare(b.n.name));
    if (!shared.length) continue;
    const top = shared[0];
    out.push({
      kind,
      headline: `${short(top.n)} is also a named ${word} of ${top.by.length} other covered companies`,
      detail: `${plural(shared.length, `of ${focusName}'s ${word}s is`, `of ${focusName}'s ${word}s are`)} named as a ${word} in two or more other covered companies' filings.`,
      names: shared.map((x) => named(x.n, `${x.by.length} others`)),
      flag: null,
    });
  }

  const hot = graph.filter((n) => (risks[n.key]?.hotspots.length ?? 0) > 0);
  if (hot.length) {
    const regions = [...new Set(hot.flatMap((n) => risks[n.key]?.hotspots ?? []))];
    out.push({
      kind: "hotspot",
      headline: `${plural(hot.length, "name's sentences name", "names' sentences name")} a hotspot region`,
      detail: `Regions named: ${list(regions)}.`,
      names: hot.map((n) => named(n, (risks[n.key]?.hotspots ?? []).join(", "))),
      flag: "geo",
    });
  }

  const newest = (n: GraphNode) => n.links.reduce((m, l) => (l.filed > m ? l.filed : m), "");
  const stale = graph.filter((n) => n.links.length > 0 && freshness(newest(n), today).status === "stale").sort((a, b) => newest(a).localeCompare(newest(b)));
  if (stale.length) {
    out.push({
      kind: "stale",
      headline: `${plural(stale.length, "tie rests", "ties rest")} only on filings more than 400 days old`,
      detail: "No newer filing read so far states them again.",
      names: stale.map((n) => named(n, `filed ${fmtDate(newest(n))}`)),
      flag: null,
    });
  }
  return out;
}
