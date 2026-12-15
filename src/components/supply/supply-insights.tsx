// What stands out about the company's supply chain (the evidence tab before a name is picked), the stepper that walks the
// names in map order, and the short brief at the head of one name's evidence. Every line comes from `src/lib/supply/insights.ts`
// and names the map nodes it rests on; a click opens a name or lights a flag on the map and never scrolls the page.
import { Fragment, type ReactNode } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Flag } from "lucide-react";
import type { GraphNode, HopNode, NodeRisk, Relation, SupplyLink } from "@/lib/supply/core";
import { KIND_WORD, nodeFacts } from "@/lib/supply/describe";
import { freshness } from "@/lib/supply/analytics";
import { alsoNamedBy, otherTies, statedBy, type Insight } from "@/lib/supply/insights";
import { fmtCompactUsd, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RELATION_ONE, type Overlay } from "./supply-map-meta";
import { RelationMark } from "./supply-marks";

/** Names listed under one line; the rest are counted, and all of them are on the map. */
const NAME_CAP = 6;
/** Other companies listed in a name's brief. */
const TICKER_CAP = 10;
const FLAG_WORD: Record<Exclude<Overlay, "none">, string> = { single: "Single source", concentration: "10%+ share", geo: "Hotspot", dollars: "Dollar figure" };
const quiet = "inline-flex h-7 shrink-0 items-center gap-1 rounded px-1.5 text-[11px] text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none";
const chipButton = "inline-flex h-7 max-w-full items-center gap-1.5 rounded border bg-card px-1.5 text-[11px] leading-4 shadow-paper transition-colors duration-150 hover:border-foreground/35 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";

export function StandOut({ insights, overlay, onFlag, onPick }: {
  insights: Insight[];
  overlay: Overlay;
  /** light (or put out) a map flag */
  onFlag: (o: Overlay) => void;
  onPick: (key: string) => void;
}) {
  if (!insights.length) return null;
  return (
    <section data-section="What stands out" aria-label="What stands out" className="mb-4">
      <h3 className="mb-1 text-xs font-semibold">What stands out</h3>
      <ul className="divide-y border-y">
        {insights.map((i) => {
          const lit = i.flag != null && overlay === i.flag;
          return (
            <li key={i.kind} data-insight={i.kind} className="py-2">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <p className="min-w-0 text-[13px] font-medium leading-5">{i.headline}</p>
                {i.flag && (
                  <button type="button" aria-pressed={lit} onClick={() => onFlag(lit ? "none" : i.flag!)} title={lit ? "Remove the flag from the map" : `Mark these names on the map (${FLAG_WORD[i.flag]})`}
                    className={cn(quiet, "-my-1", lit && "bg-secondary text-foreground")}>
                    <Flag className="size-3" aria-hidden="true" />{lit ? "Flagged" : "Flag on map"}
                  </button>
                )}
              </div>
              <p className="text-[11px] leading-4 text-muted-foreground">{i.detail}</p>
              <ul className="mt-1.5 flex flex-wrap items-center gap-1" aria-label="Names">
                {i.names.slice(0, NAME_CAP).map((n) => (
                  <li key={n.key} className="min-w-0 max-w-full">
                    <button type="button" onClick={() => onPick(n.key)} className={chipButton} aria-label={`${n.name}, ${RELATION_ONE[n.relation].toLowerCase()}${n.note ? `, ${n.note}` : ""}. Open the filing evidence.`}>
                      <RelationMark relation={n.relation} size={8} />
                      <span className="min-w-0 max-w-40 truncate font-medium">{n.name}</span>
                      {n.note && <span className="num shrink-0 text-muted-foreground">{n.note}</span>}
                    </button>
                  </li>
                ))}
                {i.names.length > NAME_CAP && <li className="px-1 text-[11px] text-muted-foreground">and <span className="num">{i.names.length - NAME_CAP}</span> more on the map</li>}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Walks the names in map order without going back to the map: back to the list, the place in the order, previous and next. */
export function NameStepper({ index, total, scope, onAll, onStep }: {
  /** place of the open name, from 0 */
  index: number;
  total: number;
  /** what the order runs over when it is narrower than the map ("inside what is isolated") */
  scope: string | null;
  onAll: () => void;
  onStep: (by: -1 | 1) => void;
}) {
  return (
    <div data-section="Name stepper" className="-mt-1 mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b pb-2">
      <button type="button" onClick={onAll} className={cn(quiet, "justify-self-start")}><ArrowLeft className="size-3" aria-hidden="true" />All names</button>
      <div className="flex items-center gap-0.5">
        <span className="mr-1 text-[11px] text-muted-foreground" aria-live="polite"><span className="num">{index + 1}</span> of <span className="num">{total}</span>{scope ? ` ${scope}` : ""}</span>
        <button type="button" onClick={() => onStep(-1)} disabled={total < 2} aria-label="Previous name" title="Previous name" className={cn(quiet, "w-7 justify-center px-0")}><ChevronLeft className="size-3.5" aria-hidden="true" /></button>
        <button type="button" onClick={() => onStep(1)} disabled={total < 2} aria-label="Next name" title="Next name" className={cn(quiet, "w-7 justify-center px-0")}><ChevronRight className="size-3.5" aria-hidden="true" /></button>
      </div>
    </div>
  );
}

/**
 * One name at a glance, above its sentences: whose filings state the tie, its figures and what they are, how old the newest
 * filing is, the other ways the same company is tied, and which other covered companies name it the same way.
 */
export function NodeBrief({ sel, focus, focusName, risk, graph, all, names, today, onPick, onGo }: {
  sel: GraphNode | HopNode;
  focus: string;
  focusName: string;
  risk: NodeRisk | undefined;
  graph: GraphNode[];
  all: SupplyLink[];
  names: Record<string, string>;
  today: string;
  onPick: (key: string) => void;
  onGo: (ticker: string) => void;
}) {
  const second = "hop" in sel;
  const facts = nodeFacts(sel, risk);
  const relation = sel.relation as Relation;
  const rows: [string, ReactNode][] = [];
  if (!second) {
    const by = statedBy(sel, focus);
    rows.push(["Stated by", by === "both" ? "Both companies' filings" : `${by === "own" ? focusName : sel.name}'s ${sel.links.length === 1 ? "filing" : "filings"} only`]);
  }
  if (facts.share != null) rows.push(["Largest stated share", <span key="s" className="num font-medium">{facts.share}%</span>]);
  if (facts.flow) rows.push([`Stated ${KIND_WORD[facts.flow.kind]}`, <span key="f" className="num font-medium">{fmtCompactUsd(facts.flow.value)}</span>]);
  if (facts.other) rows.push([`Stated ${KIND_WORD[facts.other.kind]}`, <span key="o"><span className="num font-medium">{fmtCompactUsd(facts.other.value)}</span>, not a flow</span>]);
  if (risk?.dollars != null && !facts.flow && (relation === "supplier" || relation === "customer")) rows.push(["Estimated exposure", <span key="d"><span className="num font-medium">{fmtCompactUsd(risk.dollars)}</span>, stated share × SEC revenue</span>]);
  if (facts.filed) rows.push(["Newest filing", <span key="n" className="num">{facts.form} · {fmtDate(facts.filed)} · {freshness(facts.filed, today).days} days ago</span>]);
  const also = second ? [] : otherTies(sel, graph);
  if (also.length) {
    rows.push(["Also tied as", (
      <span key="a" className="flex flex-wrap gap-1">
        {also.map((n) => (
          <button key={n.key} type="button" onClick={() => onPick(n.key)} className={chipButton} aria-label={`Open ${n.name} as a ${RELATION_ONE[n.relation as Relation].toLowerCase()}`}>
            <RelationMark relation={n.relation as Relation} size={8} />{RELATION_ONE[n.relation as Relation]}
          </button>
        ))}
      </span>
    )]);
  }
  const others = second ? [] : alsoNamedBy(sel, focus, all);
  if (others.length) {
    rows.push([`Also a named ${relation} of`, (
      <span key="b" className="flex flex-wrap items-center gap-1">
        {others.slice(0, TICKER_CAP).map((tk) => (
          <button key={tk} type="button" onClick={() => onGo(tk)} title={`Map ${names[tk] ?? tk}'s own supply chain`} aria-label={`Map ${names[tk] ?? tk}`} className={cn(chipButton, "num")}>{tk}</button>
        ))}
        {others.length > TICKER_CAP && <span className="text-[11px] text-muted-foreground">and <span className="num">{others.length - TICKER_CAP}</span> more</span>}
      </span>
    )]);
  }
  if (!rows.length) return null;
  return (
    <dl data-section="Name brief" className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-3 gap-y-1 rounded-md border bg-card/60 px-3 py-2 text-xs">
      {rows.map(([k, v]) => <Fragment key={k}><dt className="text-[11px] leading-5 text-muted-foreground">{k}</dt><dd className="min-w-0 leading-5">{v}</dd></Fragment>)}
    </dl>
  );
}
