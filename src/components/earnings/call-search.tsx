// Search across stored earnings calls: this company's, or every covered company's. A result is one
// speaker turn in its own words; it opens the call at that turn. Typing never searches: Enter or the
// button does, so the address holds what was searched.
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CompanyLogo } from "@/components/app/company-logo";
import { fmtDate, fmtInt } from "@/lib/format";
import { friendlyError } from "@/lib/errors";
import { searchEarningsCalls } from "@/lib/transcripts.functions";
import { SEARCH_MAX, SEARCH_PAGE, hitSource, searchText, snippetParts, type CallHit, type SearchWho } from "@/lib/transcripts/search";
import { cn } from "@/lib/utils";
import { Section } from "./layout";

export type SearchScope = "company" | "all";
type Patch = { q?: string | undefined; scope?: SearchScope; who?: SearchWho };

const WHO: { v: SearchWho; label: string }[] = [
  { v: "all", label: "Anyone" },
  { v: "management", label: "Management" },
  { v: "analyst", label: "Analysts" },
];
const KIND = { management: "Management", analyst: "Analyst", operator: "Operator", unidentified: "Role not identified" } as Record<string, string>;

export function CallSearch({ ticker, name, q, scope, who, openCall, openTurn, set }: { ticker: string; name: string; q?: string; scope: SearchScope; who: SearchWho; openCall?: string; openTurn?: number; set: (p: Patch) => void }) {
  const [text, setText] = useState(q ?? "");
  useEffect(() => setText(q ?? ""), [q]);
  const [limit, setLimit] = useState(SEARCH_PAGE);
  useEffect(() => setLimit(SEARCH_PAGE), [q, scope, who]);
  const phrase = q ? searchText(q) : null;
  const fn = useServerFn(searchEarningsCalls);
  const res = useQuery({
    queryKey: ["call-search", phrase, scope === "company" ? ticker : "*", who, limit],
    queryFn: () => fn({ data: { q: phrase!, ...(scope === "company" ? { tickers: [ticker] } : {}), who, limit } }),
    enabled: !!phrase,
    staleTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });
  const hits = res.data?.hits ?? [];
  const total = res.data?.total ?? 0;
  const error = res.error ? friendlyError(res.error) : res.data?.error;
  const submit = () => set({ q: searchText(text) ?? undefined });

  return (
    <Section
      id="call-search"
      name="Search calls"
      title="Search calls"
      caption={scope === "company" ? `Every stored ${name} call, word for word` : "Every stored call of every covered company, word for word"}
    >
      <form
        className="flex flex-wrap items-center gap-2 px-4 py-3"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="relative min-w-0 grow basis-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder='Words or a "quoted phrase", e.g. tariff pricing' aria-label="Search stored calls" className="h-9 pl-8 text-[13px]" maxLength={200} />
        </div>
        <div className="flex rounded-md border p-0.5" role="group" aria-label="Search in">
          {(["company", "all"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={scope === v} onClick={() => set({ scope: v })} className={cn("h-7 rounded px-2.5 text-[11px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", scope === v ? "bg-ink text-ink-foreground" : "text-muted-foreground hover:text-foreground")}>
              {v === "company" ? ticker : "All companies"}
            </button>
          ))}
        </div>
        <select value={who} onChange={(e) => set({ who: e.target.value as SearchWho })} aria-label="Said by" className="h-9 rounded-md border bg-background px-2 text-[11px]">
          {WHO.map((w) => (
            <option key={w.v} value={w.v}>
              Said by: {w.label}
            </option>
          ))}
        </select>
        <Button type="submit" size="sm" className="h-9">
          Search
        </Button>
        {q && (
          <Button type="button" size="sm" variant="ghost" className="h-9" onClick={() => set({ q: undefined })} aria-label="Clear the search">
            <X /> Clear
          </Button>
        )}
      </form>

      {phrase && (
        <div className="border-t" aria-live="polite" aria-busy={res.isFetching}>
          {res.isLoading ? (
            <p className="px-4 py-3 text-[11px] text-muted-foreground">Searching the stored calls…</p>
          ) : error ? (
            <p className="px-4 py-3 text-[11px] text-negative">{error}</p>
          ) : !hits.length ? (
            <p className="px-4 py-3 text-[11px] text-muted-foreground">
              No stored call {scope === "company" ? `of ${name} ` : ""}has “{phrase}”{who !== "all" ? ` said by ${who === "analyst" ? "an analyst" : "management"}` : ""}.
              {scope === "company" ? " Try All companies." : ""}
            </p>
          ) : (
            <>
              <p className="px-4 pt-2.5 pb-1 text-[11px] text-muted-foreground">
                <span className="num">{res.data?.capped ? `${fmtInt(total)}+` : fmtInt(total)}</span> matching {total === 1 ? "turn" : "turns"}, closest match first. Showing <span className="num">{hits.length}</span>.
              </p>
              <ol className={cn("divide-y", res.isFetching && "opacity-60")}>
                {hits.map((h) => (
                  <Hit key={`${h.callId}:${h.seq}`} h={h} showTicker={scope === "all"} q={q!} scope={scope} who={who} open={h.url === openCall && h.seq === openTurn} />
                ))}
              </ol>
              {hits.length >= limit && limit < SEARCH_MAX && total > hits.length && (
                <div className="border-t px-4 py-2">
                  <Button size="sm" variant="outline" onClick={() => setLimit((n) => Math.min(n + SEARCH_PAGE, SEARCH_MAX))} disabled={res.isFetching}>
                    Show more
                  </Button>
                </div>
              )}
              {limit >= SEARCH_MAX && total > hits.length && <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">The first {SEARCH_MAX} matches are listed. Add a word, or choose who said it, to narrow the search.</p>}
            </>
          )}
        </div>
      )}
    </Section>
  );
}

function Hit({ h, showTicker, q, scope, who, open }: { h: CallHit; showTicker: boolean; q: string; scope: SearchScope; who: SearchWho; open: boolean }) {
  const by = [h.speaker, h.speakerKind === "analyst" ? h.firm : h.role].filter(Boolean).join(", ");
  return (
    <li>
      <Link
        to="/app/companies/$ticker/calls"
        params={{ ticker: h.ticker }}
        search={{ call: h.url, turn: h.seq, q, scope, who, section: "all" }}
        resetScroll={false}
        aria-current={open ? "true" : undefined}
        className={cn("block px-4 py-2.5 transition-colors hover:bg-secondary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", open && "bg-highlight-soft")}
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
          {showTicker && (
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <CompanyLogo ticker={h.ticker} size="xs" decorative />
              {h.ticker}
            </span>
          )}
          <span className="num font-medium text-foreground">{h.quarter ?? "Call"}</span>
          {h.date && <span>{fmtDate(h.date, { month: "short", day: "numeric", year: "numeric" })}</span>}
          <span>·</span>
          <span className="min-w-0 truncate text-foreground">{by}</span>
          <span>{KIND[h.speakerKind] ?? "Role not identified"}</span>
          <span>{h.section === "qa" ? "Q&A" : "Prepared remarks"}</span>
          <span className="ml-auto">{hitSource(h)}</span>
        </span>
        <span className="mt-1 block text-[13px] leading-relaxed whitespace-pre-line">
          {snippetParts(h.snippet.replace(/\s*\n\s*/g, " ")).map((p, i) =>
            p.hit ? (
              <mark key={i} className="rounded-sm bg-highlight px-0.5 text-highlight-foreground">
                {p.text}
              </mark>
            ) : (
              p.text
            ),
          )}
        </span>
      </Link>
    </li>
  );
}
