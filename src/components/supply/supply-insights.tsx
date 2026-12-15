// What stands out about the company's supply chain (the evidence tab before a name is picked), the stepper that walks the
// names in map order, and the short brief at the head of one name's evidence. Every line comes from `src/lib/supply/insights.ts`
// and names the map nodes it rests on; a click opens a name or lights a flag on the map and never scrolls the page.
import { Fragment, type ReactNode } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, Flag } from "lucide-react";
import type { GraphNode, HopNode, NodeRisk, Relation, SupplyLink } from "@/lib/supply/core";
import { KIND_WORD, nodeFacts } from "@/lib/supply/describe";
import { freshness } from "@/lib/supply/analytics";
import { alsoNamedBy, otherTies, statedBy, type Insight, type MapShape } from "@/lib/supply/insights";
import { fmtCompactUsd, fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RELATION_COLOR, RELATION_ONE, type Overlay } from "./supply-map-meta";
import { RelationMark } from "./supply-marks";

/** Names listed under one line; the rest are counted, and all of them are on the map. */
const NAME_CAP = 6;
/** Other companies listed in a name's brief. */
const TICKER_CAP = 10;
const FLAG_WORD: Record<Exclude<Overlay, "none">, string> = { single: "Single source", concentration: "10%+ share", geo: "Hotspot", dollars: "Dollar figure" };
const quiet = "inline-flex h-7 shrink-0 items-center gap-1 rounded px-1.5 text-[11px] text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none";
const chipButton = "inline-flex h-7 max-w-full items-center gap-1.5 rounded border bg-card px-1.5 text-[11px] leading-4 shadow-paper transition-colors duration-150 hover:border-foreground/35 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none";

const STATED_WORD = { both: "Both companies' filings", own: "This company's filings only", theirs: "The other company's filing only" } as const;
const STATED_TONE = { both: "bg-foreground", own: "bg-foreground/45", theirs: "bg-foreground/20" } as const;
const share = (part: number, whole: number) => `${Math.max(0, Math.min(100, (part / whole) * 100))}%`;

/** One labelled bar of the map's make-up: its segments in order, then what each stands for with its count. */
function ShapeBar({ label, segments }: { label: string; segments: { key: string; words: string; count: number; mark: ReactNode; fill: { className?: string; color?: string } }[] }) {
  const total = segments.reduce((t, x) => t + x.count, 0);
  if (!total) return null;
  return (
    <div className="min-w-0">
      <p className="eyebrow">{label}</p>
      <div aria-hidden="true" className="mt-1.5 flex h-2 gap-px overflow-hidden rounded-sm">
        {segments.map((x) => <span key={x.key} className={cn("h-full", x.fill.className)} style={{ width: share(x.count, total), background: x.fill.color }} />)}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] leading-4 text-muted-foreground">
        {segments.map((x) => <li key={x.key} className="inline-flex items-center gap-1">{x.mark}{x.words}<span className="num text-foreground">{x.count}</span></li>)}
      </ul>
    </div>
  );
}

/** The make-up of the map above the lines: names per relation, whose filings state the ties, how many carry a figure. */
function ShapeOfMap({ shape }: { shape: MapShape }) {
  if (!shape.total) return null;
  return (
    <div data-section="Shape of the map" className="mb-3 grid grid-cols-1 gap-x-6 gap-y-3 rounded-md border bg-card/60 p-3 @2xl:grid-cols-3">
      <ShapeBar label="Names by relation" segments={shape.relations.map((r) => ({ key: r.relation, words: RELATION_ONE[r.relation], count: r.count, mark: <RelationMark relation={r.relation} size={8} />, fill: { color: RELATION_COLOR[r.relation] } }))} />
      <ShapeBar label="Stated by" segments={shape.stated.map((x) => ({ key: x.by, words: STATED_WORD[x.by], count: x.count, mark: <span aria-hidden="true" className={cn("size-2 rounded-[2px]", STATED_TONE[x.by])} />, fill: { className: STATED_TONE[x.by] } }))} />
      <ShapeBar label="Figures in the filings" segments={[
        { key: "with", words: "Stated share or flow", count: shape.flows, mark: <span aria-hidden="true" className="size-2 rounded-[2px] bg-foreground" />, fill: { className: "bg-foreground" } },
        { key: "other", words: "Other stated amount, not a flow", count: shape.others, mark: <span aria-hidden="true" className="size-2 rounded-[2px] bg-foreground/45" />, fill: { className: "bg-foreground/45" } },
        { key: "without", words: "Named without a figure", count: shape.total - shape.flows - shape.others, mark: <span aria-hidden="true" className="size-2 rounded-[2px] bg-foreground/20" />, fill: { className: "bg-foreground/20" } },
      ].filter((x) => x.count > 0)} />
    </div>
  );
}

export function StandOut({ insights, shape, overlay, onFlag, onPick, action }: {
  insights: Insight[];
  shape: MapShape;
  overlay: Overlay;
  /** light (or put out) a map flag */
  onFlag: (o: Overlay) => void;
  onPick: (key: string) => void;
  /** a control at the head of the list (the image export) */
  action?: ReactNode;
}) {
  if (!insights.length && !shape.total) return null;
  return (
    <section data-section="What stands out" aria-label="What stands out" className="@container mb-5">
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <h3 className="text-[13px] font-semibold">What stands out</h3>
        {action}
      </div>
      <ShapeOfMap shape={shape} />
      <ul className="grid grid-cols-1 gap-3 @2xl:grid-cols-2">
        {insights.map((i) => {
          const lit = i.flag != null && overlay === i.flag;
          return (
            <li key={i.kind} data-insight={i.kind} className="flex min-w-0 flex-col rounded-md border bg-card px-3.5 py-3 shadow-paper">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                <p className="min-w-0 text-[13px] font-medium leading-5">{i.headline}</p>
                {i.flag && (
                  <button type="button" data-export-skip="" aria-pressed={lit} onClick={() => onFlag(lit ? "none" : i.flag!)} title={lit ? "Remove the flag from the map" : `Mark these names on the map (${FLAG_WORD[i.flag]})`}
                    className={cn(quiet, "-my-1", lit && "bg-secondary text-foreground")}>
                    <Flag className="size-3" aria-hidden="true" />{lit ? "Flagged" : "Flag on map"}
                  </button>
                )}
              </div>
              {i.bar && i.bar.whole > 0 && (
                <div aria-hidden="true" className="mt-2 flex h-1.5 gap-px overflow-hidden rounded-sm bg-secondary">
                  {i.segments
                    ? i.segments.map((x, k) => <span key={k} className={cn("h-full", k === 0 ? "bg-foreground" : k % 2 ? "bg-foreground/45" : "bg-foreground/25")} style={{ width: share(x, 1) }} />)
                    : <span className="h-full bg-foreground" style={{ width: share(i.bar.part, i.bar.whole) }} />}
                </div>
              )}
              <p className="mt-1.5 text-[11px] leading-4 text-muted-foreground">{i.detail}</p>
              <ul className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label="Names">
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
