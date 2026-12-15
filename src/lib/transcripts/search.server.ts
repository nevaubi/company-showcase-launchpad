import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { coverageOf } from "@/lib/coverage";
import {
  SEARCH_CAP,
  SEARCH_MAX,
  dropCovered,
  searchText,
  type CallHit,
  type CallSearchResult,
  type CoverDoc,
  type SearchWho,
} from "./search";
import type { StoredSourceKind } from "./stored";

const KINDS: readonly string[] = ["issuer", "published", "vendor"];

/** Speaker turns matching a phrase across the stored calls, best match first. Reads the tables only. */
export async function searchCalls(input: {
  q: string;
  tickers?: string[];
  since?: string;
  who?: SearchWho;
  section?: "prepared" | "qa";
  limit?: number;
}): Promise<CallSearchResult> {
  const q = searchText(input.q);
  if (!q) return { hits: [], total: 0, capped: false, error: "Type at least two letters to search." };
  const tickers = (input.tickers ?? []).map((t) => t.toUpperCase()).filter((t) => coverageOf(t));
  if (input.tickers?.length && !tickers.length) return { hits: [], total: 0, capped: false, error: "Not a covered company" };
  const limit = Math.min(Math.max(input.limit ?? 20, 1), SEARCH_MAX);
  const { data, error } = await supabaseAdmin.rpc("call_search", {
    _q: q,
    ...(tickers.length ? { _tickers: tickers } : {}),
    ...(input.since ? { _since: input.since } : {}),
    ...(input.who && input.who !== "all" ? { _speaker_kinds: [input.who] } : {}),
    ...(input.section ? { _section: input.section } : {}),
    _limit: limit,
    _offset: 0,
  });
  if (error) {
    console.error("call_search failed", error.code, error.message);
    return { hits: [], total: 0, capped: false, error: "Call search is temporarily unavailable." };
  }
  const rows = data ?? [];
  const total = Number(rows[0]?.total ?? 0);
  let hits: CallHit[] = rows
    .filter((r) => KINDS.includes(r.source_kind) && r.source_url)
    .map((r) => ({
      callId: r.call_id,
      seq: r.seq,
      ticker: r.ticker,
      date: r.call_date,
      quarter: r.fiscal_label,
      kind: r.kind,
      sourceKind: r.source_kind as StoredSourceKind,
      sourceName: r.source_name,
      url: r.source_url,
      section: r.section === "qa" ? "qa" : "prepared",
      speaker: r.speaker,
      speakerKind: r.speaker_kind,
      role: r.role,
      firm: r.firm,
      snippet: r.snippet,
    }));
  const vendorHits = hits.filter((h) => h.sourceKind === "vendor");
  if (vendorHits.length) {
    const hitTickers = [...new Set(vendorHits.map((h) => h.ticker))];
    const { data: docs, error: e2 } = await supabaseAdmin
      .from("call_documents")
      .select("call_id,ticker,call_date,fiscal_year,fiscal_quarter,source_kind")
      .in("ticker", hitTickers)
      .order("call_id")
      .limit(5000);
    if (e2) {
      console.error("call_search cover read failed", e2.code, e2.message);
      return { hits: [], total: 0, capped: false, error: "Call search is temporarily unavailable." };
    }
    const all = (docs ?? []) as (CoverDoc & { call_id: string })[];
    hits = dropCovered(
      hits,
      new Map(all.filter((d) => d.source_kind === "vendor").map((d) => [d.call_id, d])),
      all.filter((d) => d.source_kind !== "vendor"),
    );
  }
  return { hits, total, capped: total >= SEARCH_CAP };
}
