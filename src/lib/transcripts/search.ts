// Search across every stored call (call_documents, call_passages, read through the database's
// call_search). Pure: the server reader, the Calls page, the assistant and tests share it.
// A hit is one speaker turn; its excerpt is the turn's own words, never rewritten.
import type { StoredSourceKind } from "./stored";

export const SEARCH_WHO = ["all", "management", "analyst"] as const;
export type SearchWho = (typeof SEARCH_WHO)[number];
/** The database stops counting at this many matching turns. */
export const SEARCH_CAP = 5000;
export const SEARCH_PAGE = 20;
export const SEARCH_MAX = 100;

export interface CallHit {
  callId: string;
  /** Position of the turn in the stored call. */
  seq: number;
  ticker: string;
  date: string | null;
  quarter: string | null;
  /** "transcript" or "remarks" (prepared remarks only). */
  kind: string;
  sourceKind: StoredSourceKind;
  sourceName: string;
  /** The address the Calls page opens the call by. */
  url: string;
  section: "prepared" | "qa";
  speaker: string;
  speakerKind: string;
  role: string | null;
  firm: string | null;
  /** The turn's words around the match, matched words wrapped in [[ ]]. */
  snippet: string;
}
export interface CallSearchResult {
  hits: CallHit[];
  /** Matching turns in the database, counted up to SEARCH_CAP. */
  total: number;
  capped: boolean;
  error?: string;
}

/** What is sent to the database: trimmed, one line, at most 200 characters; null when there is nothing to search for. */
export function searchText(raw: string): string | null {
  const q = raw.replace(/\s+/g, " ").trim().slice(0, 200);
  return /[\p{L}\p{N}]{2}/u.test(q) ? q : null;
}

export const whoOf = (v: unknown): SearchWho => (SEARCH_WHO as readonly string[]).includes(String(v)) ? (v as SearchWho) : "all";

/** The excerpt as plain and matched pieces, in order. An unclosed mark is left as text. */
export function snippetParts(snippet: string): { text: string; hit: boolean }[] {
  const out: { text: string; hit: boolean }[] = [];
  // matched words side by side ("[[GLP]][[-1]]", "[[data]] [[center]]") are one mark
  snippet = snippet.replace(/\]\]( ?)\[\[/g, "$1");
  let at = 0;
  while (at < snippet.length) {
    const a = snippet.indexOf("[[", at);
    const b = a < 0 ? -1 : snippet.indexOf("]]", a + 2);
    if (a < 0 || b < 0) break;
    if (a > at) out.push({ text: snippet.slice(at, a), hit: false });
    if (b > a + 2) out.push({ text: snippet.slice(a + 2, b), hit: true });
    at = b + 2;
  }
  if (at < snippet.length) out.push({ text: snippet.slice(at), hit: false });
  return out;
}
export const snippetText = (snippet: string) => snippetParts(snippet).map((p) => p.text).join("");

export interface CoverDoc {
  ticker: string;
  call_date: string | null;
  fiscal_year: number | null;
  fiscal_quarter: number | null;
  source_kind: string;
}
const DAY = 86400_000;
/**
 * The Calls page lists a vendor's transcript only for a period no other copy covers (same fiscal quarter,
 * or a call within three days). Search follows the same rule, so a hit always opens a listed call.
 * `own` are the non-vendor call rows of the tickers in `hits`; `vendor` the vendor rows of those calls.
 */
export function dropCovered<H extends { callId: string; ticker: string; sourceKind: string }>(
  hits: H[],
  vendor: Map<string, CoverDoc>,
  own: CoverDoc[],
): H[] {
  return hits.filter((h) => {
    if (h.sourceKind !== "vendor") return true;
    const v = vendor.get(h.callId);
    if (!v) return false;
    return !own.some(
      (o) =>
        o.ticker === v.ticker &&
        o.source_kind !== "vendor" &&
        ((v.fiscal_year != null && v.fiscal_quarter != null && o.fiscal_year === v.fiscal_year && o.fiscal_quarter === v.fiscal_quarter) ||
          (!!o.call_date && !!v.call_date && Math.abs(Date.parse(o.call_date) - Date.parse(v.call_date)) <= 3 * DAY)),
    );
  });
}

/** Where a hit is named as coming from: a vendor is always named as a vendor. */
export function hitSource(h: Pick<CallHit, "sourceKind" | "sourceName" | "kind">): string {
  if (h.sourceKind === "vendor") return `Transcript from ${h.sourceName}`;
  if (h.sourceKind === "issuer") return h.kind === "remarks" ? "Company's prepared remarks" : "Company's transcript";
  return h.sourceName;
}
