import { forecastReading } from "@/lib/estimates/range-quality";
// Browser-side executors for the research agent's function tools. Data comes from
// the bundled SEC datasets plus live Yahoo/FRED/EDGAR calls through server functions.
import { getEstimates } from "@/lib/estimates.functions";
import { getPlantHazards } from "@/lib/hazards.functions";
import { hazardLink } from "@/lib/alt/hazards";
import { PERIOD_LABEL, actionSummary, ratingLabel } from "@/lib/estimates/core";
import type { QueryClient } from "@tanstack/react-query";
import { companyQuery, macroQuery, newsQuery, pricesQuery, quotesQuery, universeQuery, type Range } from "@/lib/data";
import { COVERAGE, companyCiks, coverageOf, macroDef } from "@/lib/coverage";
import { getFilingDocument, searchFilings } from "@/lib/sec.functions";
import { crawlSite, extractFromPage, fetchUrl, mapSite, readWebpage, webSearch } from "@/lib/web.functions";
import { getEarningsTranscript, listEarningsCalls, searchEarningsCalls } from "@/lib/transcripts.functions";
import { searchText, snippetText, whoOf } from "@/lib/transcripts/search";
import { getPromises } from "@/lib/earnings.functions";
import { credibility } from "@/lib/earnings/promises";
import { alertsQuery } from "@/components/app/alerts-bell";
import { durationDays } from "@/lib/financials/build";
import { assessCurrency } from "@/lib/financials/currency";
import type { CompanyDataset, Row } from "@/lib/financials/types";
import { runSandbox } from "@/lib/research/sandbox";
import { disclosureQuery, supplyLinksQuery, taggedSharesQuery } from "@/lib/supply/query";
import { disclosureEvidence } from "@/lib/supply/disclosures";
import { supabase } from "@/integrations/supabase/client";
import { altLeadersQuery, fmtAlt, leaderStats, readAlt, type AltRow } from "@/lib/alt/query";
import { focusGraph, simulateShock, type RiskLink } from "@/lib/supply/core";
import { supplyNodeLine } from "@/lib/supply/assistant-text";
import { supplyHref } from "@/lib/supply/url-state";
import type { UniverseEntry } from "@/lib/financials/types";
import { allSeries, auctionsQuery, crowding, gauges, hedgeFundsQuery } from "@/lib/hedge/query";
import { mostUnusual, readAuctions, seriesStats } from "@/lib/hedge/core";
import { annualizedVol, maxDrawdown, pctChangeOver, returns, sma } from "@/lib/indicators";
import { addTourStop, agentRoot, countText, findOnPage, highlight, inspectElement, locate, locateNear, nextPin, outline, pageMap, pagePath, playStops, readRegion, readTable, regionOf, safeClick, bringIntoView, type LocateKind, type Pin, type StopSpec } from "@/lib/research/dom-agent";
import { isAppPath, siteMapText } from "@/lib/research/site-map";
import { canvas, checkView, parseOrRepair, parseViewSpec } from "@/lib/research/views";
import { viewLabel } from "@/lib/research/view-spec";
import { partnerFile } from "@/lib/data";
import { coverageText } from "@/lib/coverage/assistant-text";
import { companyCoverageQuery } from "@/lib/coverage/read";
import { adjustedSummary, suspectNotices, type CommentsFile, type Form144File } from "@/lib/filings/review";
import { irPageKey, loadIrPage } from "@/lib/ir/client";
import { irSearch, type IrFreq } from "@/lib/research/ir-search";
import { botsText, setupsText, type BotView } from "@/lib/research/trading-text";
import { buildChain, chainText, type ChainFlow } from "@/lib/supply/chain";
import { botsQuery, setupsQuery } from "@/lib/signals/queries";
import { botStats } from "@/lib/signals/bots";
import type { Family } from "@/lib/signals/strategies";
import { passages, storeIndexQuery, storeText } from "@/lib/ir/store";
import { searchDocuments } from "@/lib/ir/search";
import { computedDigest, getAnalystTrackRecord, getCallAnalysis, getCallThemes, getTrialCatalysts, getEarningsSeason, fmtVal, getEarningsWorkup, getFinancials, getKpiSignals, getKpis, getQuantProfile, searchDocTables } from "@/lib/research/intel";
import { buildFile, fmtBytes, type Cell, type FileFormat } from "@/lib/research/files";
import { exposureIndexQuery, filingDetailQuery, namedByQuery } from "@/lib/xbrl/queries";
import { bankStatesText, companyExposureText, insurersText, lendersText, regionText, stateDepositsText, type InsurerSort } from "@/lib/xbrl/exposure-text";
import { depositsByStateQuery, medicareStateQuery } from "@/lib/alt/query";
import { geoCompanyText, geoStateText } from "@/lib/alt/medicare-geo";
import { triText } from "@/lib/alt/tri";
import { optionsBoardQuery, optionsHistoryQuery } from "@/lib/options/data";
import { optionsBoardText, optionsCompanyText, type OptionsSort } from "@/lib/options/text";
import { earningsIndexQuery, todayIso } from "@/lib/calendars/data";
import { quoteHistory } from "@/lib/options/as-of";
import { nextEarnings } from "@/lib/company/catalysts";
import { detailText, type DetailSection } from "@/lib/xbrl/text";
import { browserFiles, browserStart, browserStatus, browserStop } from "@/lib/browser.functions";
import { industryMethod } from "@/lib/research/industry-method";
import { industryWorkup } from "@/lib/research/group-context";
import { overviewQuery as sectorOverviewQuery } from "@/lib/sectors/groups";
import { runOfficialSourceTool } from "@/lib/sources/research-reader";

const MAX = 9000;
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const clip = (s: string) => (s.length > MAX ? `${s.slice(0, MAX)}\n…[truncated]` : s);

export interface ToolRun {
  output: string;
  /** Short human summary for the step list */
  summary: string;
  /** Filings referenced, for citation chips */
  refs?: { ticker: string; accn: string; doc?: string; label: string }[];
  /** The walkthrough stops a highlight or guide call left on the page, so the UI can cite and replay them. */
  pins?: Pin[];
  /** Next moves offered to the user as buttons under the answer. */
  choices?: string[];
}

async function dataset(qc: QueryClient, ticker: string): Promise<CompanyDataset> {
  const t = ticker.toUpperCase();
  if (!coverageOf(t)) {
    // Suggest near matches instead of listing all ~1,800 covered tickers into the model's context.
    const close = COVERAGE.filter((c) => c.ticker.startsWith(t.slice(0, 2)) || c.shortName.toUpperCase().includes(t)).slice(0, 8).map((c) => `${c.ticker} (${c.shortName})`);
    throw new Error(`${t} is not in coverage (${COVERAGE.length} companies).${close.length ? ` Closest: ${close.join(", ")}.` : ""} Use screen_companies to find covered tickers, or web_search for other companies.`);
  }
  return qc.fetchQuery(companyQuery(t));
}

function htmlToText(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, ix\\:header, [style*='display:none'], [style*='display: none']").forEach((e) => e.remove());
  doc.querySelectorAll("tr").forEach((tr) => tr.append(doc.createTextNode("\n")));
  doc.querySelectorAll("td, th").forEach((td) => td.append(doc.createTextNode(" | ")));
  doc.querySelectorAll("p, div, br, h1, h2, h3, h4, li").forEach((e) => e.append(doc.createTextNode("\n")));
  return (doc.body?.textContent ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/( \| )+\n/g, "\n")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

/** App hooks available to the side-panel assistant. */
export interface AgentCtx {
  navigate?: (href: string) => void;
  /** Read a walkthrough stop aloud; the walkthrough waits for it to finish before moving on. */
  narrate?: (text: string) => Promise<void>;
  /** True once the user has stopped or redirected the run; long page actions end early. */
  stopped?: () => boolean;
}

const PAGE_PATH: Record<string, (t: string) => string> = {
  dashboard: () => "/app",
  companies: () => "/app/companies",
  company: (t) => `/app/companies/${t}`,
  financials: (t) => `/app/companies/${t}/financials`,
  segments: (t) => `/app/companies/${t}/ir`,
  valuation: (t) => `/app/companies/${t}/valuation`,
  filings: (t) => `/app/companies/${t}/filings`,
  filing_changes: (t) => `/app/companies/${t}/redline`,
  reports: (t) => (t ? `/app/companies/${t}/reports` : "/app/reports"),
  insiders: (t) => `/app/companies/${t}/insiders`,
  calls: (t) => `/app/companies/${t}/calls`,
  ir: (t) => `/app/companies/${t}/ir`,
  supply_chain: (t) => supplyHref({ t: t || undefined }),
  ideas: () => "/app/ideas",
  markets: () => "/app/markets",
  macro: () => "/app/macro",
  sectors: () => "/app/sectors",
  research: () => "/app/research",
  theses: () => "/app/theses",
  docs: () => "/app/office",
  hedge_funds: () => "/app/hedge-funds",
  alt_data: () => "/app/alt-data",
};

/** Flat TTM metrics per company — shared by screen_companies and run_code. */
export function flatUniverse(companies: UniverseEntry[]) {
  return companies.map((c) => {
    const t = c.f?.ttm ?? {};
    const b = c.f?.bs ?? {};
    const rev = t.revenue ?? c.revenueTTM ?? null;
    const div = (a: number | undefined | null) => (a != null && rev ? a / rev : null);
    return {
      ticker: c.ticker, name: c.name, sector: c.sector, industry: c.industry, asOf: c.f?.asOf ?? null,
      ...t, ...b, revenue: rev,
      grossMargin: c.grossMarginTTM ?? div(t.grossProfit), operatingMargin: div(t.operatingIncome), netMargin: div(t.netIncome), fcfMargin: div(t.fcf),
      rndIntensity: div(t.rnd), capexIntensity: div(t.capex != null ? Math.abs(t.capex) : null),
      revenueGrowthYoY: c.revenueGrowthYoY, revenueCagr3y: c.f?.revenueCagr3y ?? null, revenueCagr5y: c.f?.revenueCagr5y ?? null, epsGrowthYoY: c.f?.epsGrowthYoY ?? null,
    } as Record<string, string | number | null>;
  });
}

const fmtMetric = (k: string, v: unknown) =>
  typeof v !== "number" ? String(v ?? "–") : /Margin|Growth|Cagr|Intensity/.test(k) ? `${(v * 100).toFixed(1)}%` : k === "epsDiluted" ? `$${v.toFixed(2)}` : `$${(v / 1e6).toLocaleString("en-US", { maximumFractionDigits: 0 })}M`;

// Tools that move the user's page run one at a time, in the order the model issued them. Issued together
// they would otherwise scroll and mark at once and fight over the viewport.
const PAGE_TOOLS = new Set(["scroll_to", "highlight", "read_section", "click", "guide", "navigate_to", "go_to_path", "set_layout", "find_on_page", "read_table", "inspect_element"]);
let pageQueue: Promise<unknown> = Promise.resolve();

export function runTool(qc: QueryClient, name: string, args: Record<string, unknown>, ctx: AgentCtx = {}): Promise<ToolRun> {
  if (!PAGE_TOOLS.has(name)) return runToolNow(qc, name, args, ctx);
  const run = pageQueue.then(() => runToolNow(qc, name, args, ctx));
  pageQueue = run.catch(() => undefined);
  return run;
}

async function runToolNow(qc: QueryClient, name: string, args: Record<string, unknown>, ctx: AgentCtx = {}): Promise<ToolRun> {
  switch (name) {
    case "search_official_sources":
    case "inspect_official_source":
    case "query_official_records":
      return runOfficialSourceTool(name,args,qc);
    case "screen_companies": {
      const u = await qc.fetchQuery(universeQuery);
      let rows = flatUniverse(u.companies);
      const sector = typeof args.sector === "string" ? args.sector.toLowerCase() : "";
      if (sector) rows = rows.filter((r) => `${r.sector} ${r.industry}`.toLowerCase().includes(sector));
      for (const f of (args.filters as { metric: string; op: string; value: number }[]) ?? []) {
        rows = rows.filter((r) => {
          const v = r[f.metric];
          if (typeof v !== "number") return false;
          return f.op === ">" ? v > f.value : f.op === ">=" ? v >= f.value : f.op === "<" ? v < f.value : f.op === "<=" ? v <= f.value : v === f.value;
        });
      }
      const sk = String(args.sort_by ?? "revenue");
      rows.sort((a, b) => ((Number(b[sk]) || -Infinity) - (Number(a[sk]) || -Infinity)) * (args.descending === false ? -1 : 1));
      const cols = [...new Set([sk, ...((args.columns as string[]) ?? [])])].slice(0, 8);
      const n = Math.max(1, Math.min(100, Number(args.limit) || 15));
      const lines = rows.slice(0, n).map((r) => `${r.ticker} ${r.name} | ${cols.map((c) => `${c} ${fmtMetric(c, r[c])}`).join(" | ")}`);
      return { output: `${rows.length} companies match (TTM, from SEC statements).\n${lines.join("\n")}`, summary: `${rows.length} matches` };
    }
    case "run_code": {
      const u = await qc.fetchQuery(universeQuery);
      const companies: Record<string, unknown> = {};
      for (const t of ((args.tickers as string[]) ?? []).slice(0, 12)) {
        const d = await dataset(qc, t);
        const pack = (st: { periods: { label: string }[]; rows: Row[] }) => ({ periods: st.periods.map((p) => p.label), rows: Object.fromEntries(st.rows.map((r) => [r.key, r.cells.map((c) => c?.v ?? null)])) });
        companies[t.toUpperCase()] = Object.fromEntries((["income", "balance", "cashflow", "kpis"] as const).map((k) => [k, { annual: d.statements.annual[k] ? pack(d.statements.annual[k]) : null, quarterly: d.statements.quarterly[k] ? pack(d.statements.quarterly[k]) : null }]));
      }
      const prices: Record<string, [string, number][]> = {};
      for (const s of ((args.price_symbols as string[]) ?? []).slice(0, 8)) {
        const p = await qc.fetchQuery(pricesQuery(s.toUpperCase(), "2y", "1d")).catch(() => null);
        if (p) prices[s.toUpperCase()] = p.bars.map((b) => [b[0], b[5]]);
      }
      const r = await runSandbox(String(args.code ?? ""), { universe: flatUniverse(u.companies), companies, prices });
      const out = [r.logs.length ? `console:\n${r.logs.join("\n")}` : "", r.result ? `result:\n${r.result}` : "", r.error ? `ERROR: ${r.error}` : ""].filter(Boolean).join("\n\n");
      const extra: string[] = [];
      if (args.show_in_canvas) {
        canvas.addView({ type: "code", title: typeof args.title === "string" && args.title ? args.title : "Code run", code: String(args.code ?? "").slice(0, 12000), stdout: r.logs.join("\n").slice(0, 20000) || undefined, result: r.result.slice(0, 20000) || undefined, error: r.error?.slice(0, 4000) });
        extra.push("Code and output shown in the canvas.");
      }
      // A returned {view: <spec>} (or {views: [...]}) renders straight into the canvas.
      if (r.ok && r.result) {
        try {
          const parsed = JSON.parse(r.result) as { view?: unknown; views?: unknown[] };
          for (const v of [...(parsed.view ? [parsed.view] : []), ...(Array.isArray(parsed.views) ? parsed.views : [])].slice(0, 8)) {
            const pv = parseViewSpec(v);
            if (pv.ok) {
              canvas.addView(pv.spec);
              extra.push(`Rendered ${pv.spec.type} view.`);
            } else extra.push(`View rejected: ${pv.error}`);
          }
        } catch {
          /* plain result */
        }
      }
      return {
        output: clip([out || "(no output — use return or console.log)", ...extra].join("\n\n")),
        summary: r.ok ? `ran in ${r.ms}ms` : `error: ${r.error?.split("\n")[0].slice(0, 80)}`,
      };
    }
    case "get_alt_data": {
      const LEAD: Record<string, string> = { settlement: "Fails to deliver (avg daily balance)", attention: "Wikipedia pageviews", complaints: "CFPB consumer complaints", bank: "Total deposits", contracts: "Federal contract obligations", regulatory: "Federal Register documents naming the company", medicare: "Medicare Part D spending", tri: "Toxic releases (TRI)" };
      if (args.dataset === "medicare_states") {
        if (args.ticker) {
          const tk = String(args.ticker).toUpperCase();
          // ≤ ~55 rows a year (states + total), so one page holds every year
          const rows = await readAlt("ticker,date,title,value,meta,source_url", (q) => q.eq("ticker", tk).eq("dataset", "medicare_states").order("uid").limit(1000), qc).catch((e: Error) => e);
          if (rows instanceof Error) return { output: `Error: ${rows.message}`, summary: "Medicare by state failed" };
          return { output: clip(geoCompanyText(rows as never, tk)), summary: `${tk} Medicare drugs by state` };
        }
        const st = String(args.since ?? "").toUpperCase().slice(0, 2);
        if (!/^[A-Z]{2}$/.test(st)) return { output: "For a cross-company Medicare state ranking pass the two-letter state code in since (e.g. 'TX').", summary: "state needed" };
        const r = await qc.fetchQuery(medicareStateQuery(st));
        return { output: clip(geoStateText(r.rows, st, r.latest)), summary: `${st} Medicare drug makers` };
      }
      if (args.dataset === "tri" && args.ticker) {
        const tk = String(args.ticker).toUpperCase();
        const rows = await readAlt("date,title,value,meta,source_url", (q) => q.eq("ticker", tk).eq("dataset", "tri").order("date").limit(100), qc).catch((e: Error) => e);
        if (rows instanceof Error) return { output: `Error: ${rows.message}`, summary: "TRI failed" };
        return { output: clip(triText(rows as never, tk)), summary: `${tk} plants (EPA TRI)` };
      }
      if (!args.ticker && args.dataset && LEAD[String(args.dataset)]) {
        const d = String(args.dataset);
        const rows = await qc.fetchQuery(altLeadersQuery(d, LEAD[d]));
        const ranked = rows.map((r) => ({ r, ...leaderStats(r) }));
        const top = (k: "value" | "vsTypical" | "chg") => [...ranked].sort((a, b) => ((k === "value" ? b.r.value : b[k]) ?? -Infinity) - ((k === "value" ? a.r.value : a[k]) ?? -Infinity)).slice(0, 15);
        const line = (x: (typeof ranked)[number]) => `${x.r.ticker} ${x.r.date} ${fmtAlt(x.r.value, x.r.unit)}${x.vsTypical != null ? ` ${x.vsTypical.toFixed(1)}× its trailing-year median` : ""}${x.chg != null ? ` ${x.chg >= 0 ? "+" : ""}${(x.chg * 100).toFixed(0)}% vs 1y` : ""} <${x.r.source_url}>`;
        const out = [`${LEAD[d]} — ${rows.length} companies`, "LARGEST:", ...top("value").map(line), "MOST ABOVE THEIR OWN NORMAL:", ...top("vsTypical").map(line), "BIGGEST RISE VS 1Y:", ...top("chg").map(line)];
        return { output: clip(out.join("\n")), summary: `${rows.length}-company ${d} leaderboard` };
      }
      // screened: the assistant never sees a row filed under the wrong company (src/lib/alt/screen.ts)
      const data = await readAlt<AltRow>(
        "ticker,dataset,kind,date,title,value,unit,meta,source_url",
        (q) => {
          q = q.order("date", { ascending: false }).limit(400);
          if (args.ticker) q = q.eq("ticker", String(args.ticker).toUpperCase());
          if (args.dataset) q = q.eq("dataset", String(args.dataset));
          if (args.since) q = q.gte("date", String(args.since));
          return q;
        },
        qc,
      ).catch((e: Error) => e);
      if (data instanceof Error) return { output: `Error: ${data.message}`, summary: "alt data failed" };
      const lines = data.map((r: any) => `${r.date} ${r.ticker} [${r.dataset}${r.kind === "series" ? " series" : ""}] ${r.title}${r.value != null ? ` = ${fmtAlt(r.value, r.unit)}` : ""}${r.meta?.category ? ` (${r.meta.category})` : ""}${r.meta?.filers ? ` filers: ${r.meta.filers.slice(0, 3).join("; ")}` : ""}${r.meta?.agencies?.length ? ` agencies: ${r.meta.agencies.join("; ")}` : ""} <${r.source_url}>`);
      return { output: clip(lines.join("\n") || "No alt data rows match."), summary: `${data.length} alt-data rows` };
    }
    case "get_hedge_fund_data": {
      const p = await qc.fetchQuery(hedgeFundsQuery);
      const all = allSeries(p);
      const terms = String(args.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      if (!terms.length || terms.includes("overview") || terms.includes("crowding")) {
        const gs = gauges(p); const cr = crowding(gs);
        lines.push(`CROWDING COMPOSITE ${cr.score?.toFixed(2)}σ (avg signed z of leverage/funding gauges)`);
        for (const g of gs) { const s = seriesStats(g.data, g.unit)!; lines.push(`${g.label}: ${s.latest[1].toPrecision(4)} ${g.unit} (${s.latest[0]}) z=${s.z?.toFixed(2)} pct=${s.percentile.toFixed(0)}${s.record ? ` RECORD ${s.record}` : ""} yoy=${JSON.stringify(s.yoy)} [${g.formula ?? g.sources[0]}]`); }
        const cutoff = new Date(Date.now() - 200 * 86400_000).toISOString().slice(0, 10);
        lines.push("MOST UNUSUAL:", ...mostUnusual(all, cutoff, 15).map((u) => `${u.m} ${u.name} z=${u.z.toFixed(2)}${u.record ? ` record ${u.record}` : ""} (${u.date})`));
      } else {
        const hits = all.filter((s) => terms.every((t) => `${s.m} ${s.name}`.toLowerCase().includes(t))).slice(0, 12);
        for (const s of hits) {
          const st = seriesStats(s.data, s.unit)!;
          lines.push(`${s.m} — ${s.name} [${s.unit}, ${s.freq}] latest ${s.data.at(-1)![1]} (${st.latest[0]}) z=${st.z?.toFixed(2)} pct=${st.percentile.toFixed(0)} high ${st.high[1]} (${st.high[0]}) low ${st.low[1]} (${st.low[0]}) last8: ${s.data.slice(-8).map((d) => `${d[0]}=${d[1]}`).join(", ")} <${s.url}>`);
        }
      }
      return { output: clip(lines.join("\n") || "No hedge fund series match; try fewer words."), summary: `${lines.length} hedge fund lines` };
    }
    case "get_promises": {
      const t = String(args.ticker).toUpperCase();
      const r = await getPromises({ data: { ticker: t } });
      if (!r.promises.length) return { output: r.error ?? "No promises found", summary: "no promises" };
      const c = credibility(r.promises);
      return {
        output: clip([`${t} credibility ${c.score != null ? Math.round(c.score * 100) : "n/a"} (kept ${c.kept}, partial ${c.partial}, missed ${c.missed}, pending ${c.pending})`, ...r.promises.map((p) => `${p.callDate} [${p.status}] ${p.summary} — "${p.quote}" <${p.callUrl}>${p.outcomeQuote ? ` → ${p.outcomeCallDate}: "${p.outcomeQuote}" <${p.outcomeUrl}>` : ""}`)].join("\n")),
        summary: `${r.promises.length} promises`,
      };
    }
    case "get_filing_changes": {
      const t = String(args.ticker).toUpperCase();
      const form = args.form === "10-Q" ? "10-Q" : "10-K";
      const { REDLINE_VERSION, textsOf } = await import("@/lib/redline/core");
      const { data: row } = await supabase.from("filing_redlines").select("payload").eq("ticker", t).eq("form", form).eq("version", REDLINE_VERSION).order("to_filed", { ascending: false }).limit(1).maybeSingle();
      if (!row) return { output: `No stored ${form} comparison for ${t}. Open /app/companies/${t}/redline to compare filings on the spot.`, summary: "no comparison" };
      const r = row.payload as unknown as import("@/lib/redline/core").Redline;
      const titles = new Map(r.sections.map((x) => [x.key, x.title]));
      const top = r.changes.filter((c) => !c.figuresOnly && c.level !== "low").sort((a, b) => b.score - a.score).slice(0, 25);
      const cut = (x: string | null, n: number) => (!x ? "" : x.length > n ? `${x.slice(0, n)}…` : x);
      const lines = [
        `${t} ${form} filed ${r.to.filed} (accn ${r.to.accn}) vs ${r.from.filed} (accn ${r.from.accn}).`,
        `Sections: ${r.sections.map((x) => `${x.title} +${x.added}/-${x.removed}/~${x.changed} (high ${x.high})`).join("; ")}`,
        ...top.map((c) => {
          const tx = textsOf(c);
          const added = c.ops ? c.ops.filter((o) => o.t === "+").map((o) => o.s.trim()).join(" … ") : "";
          return [
            `[${c.level} ${c.score}] ${titles.get(c.section) ?? c.section} · ${c.type}${c.isHeading ? " (heading)" : ""}${c.context ? ` under "${cut(c.context, 100)}"` : ""} — ${c.why.join("; ")}`,
            c.type === "removed" ? `  OLD (accn ${r.from.accn}): "${cut(tx.before, 500)}"` : `  NEW (accn ${r.to.accn}): "${cut(tx.after, 500)}"`,
            c.type === "changed" ? `  ADDED WORDS: "${cut(added, 300)}"` : "",
          ].filter(Boolean).join("\n");
        }),
      ];
      return { output: clip(lines.join("\n")), summary: `${top.length} material changes` };
    }
    case "get_estimates": {
      const t = String(args.ticker).toUpperCase();
      const r = await getEstimates({ data: { ticker: t } });
      const e = r.estimates;
      if (!e) return { output: r.error ?? "No estimates", summary: "no estimates" };
      const s = actionSummary(e.actions, new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10));
      const lines = [
        `${t} Yahoo Finance consensus (as of ${e.asOf}): rating ${ratingLabel(e.rating.mean)} (${e.rating.mean?.toFixed(2) ?? "n/a"}), price ${e.price}, targets: ${forecastReading({ avg: e.target.mean, low: e.target.low, high: e.target.high }, e.target.analysts)}; median ${e.target.median ?? "unavailable"}`,
        ...e.periods.map((p) => `${PERIOD_LABEL[p.code]} (ending ${p.endDate}): EPS ${forecastReading(p.eps, p.eps.analysts)} (year ago ${p.eps.yearAgo ?? "unavailable"}); revenue ${forecastReading(p.revenue, p.revenue.analysts)} (year ago ${p.revenue.yearAgo ?? "unavailable"}); EPS trend now ${p.trend.current} / 7d ${p.trend.d7} / 30d ${p.trend.d30} / 90d ${p.trend.d90}; revisions 30d up ${p.revisions.up30} down ${p.revisions.down30}`),
        `Surprises: ${e.surprises.map((x) => `${x.quarter} ${x.actual} vs ${x.estimate} (${x.surprisePct})`).join("; ")}`,
        `Last 90d: ${s.upgrades} upgrades, ${s.downgrades} downgrades, ${s.targetRaises} target raises, ${s.targetCuts} cuts`,
        ...e.actions.slice(0, 15).map((a) => `${a.date} ${a.firm} ${a.action} ${a.fromGrade}->${a.toGrade} PT ${a.priorTarget ?? ""}->${a.target ?? ""}`),
      ];
      return { output: clip(lines.join("\n")), summary: `${t} estimates` };
    }
    case "get_alerts": {
      const { data: wl } = await supabase.from("watchlist").select("ticker");
      const tickers = (wl ?? []).map((w) => w.ticker).sort();
      if (!tickers.length) return { output: "Watchlist is empty.", summary: "no watchlist" };
      const all = await qc.fetchQuery(alertsQuery(tickers));
      const rows = all.filter((a) => !args.ticker || a.ticker === String(args.ticker).toUpperCase()).slice(0, 60);
      return { output: clip(rows.map((a) => `${a.at.slice(0, 10)} ${a.ticker} [${a.kind}] ${a.title}${a.detail ? ` — ${a.detail}` : ""}${a.filing ? ` accn ${a.filing.accn}` : a.url ? ` <${a.url}>` : ""}`).join("\n") || "No alerts."), summary: `${rows.length} alerts` };
    }
    case "search_documents": {
      const hits = await searchDocuments({
        q: String(args.query),
        tickers: Array.isArray(args.tickers) ? (args.tickers as string[]).map((t) => t.toUpperCase()) : undefined,
        types: Array.isArray(args.doc_types) ? (args.doc_types as string[]) : undefined,
        since: args.since ? String(args.since) : undefined,
        limit: 40,
      });
      return {
        output: clip(hits.map((h) => `${h.ticker} | doc ${h.doc_id} | ${h.doc_type ?? "doc"} ${h.fiscal_label ?? ""} | published ${h.published ?? "?"} | page ${h.page ?? "?"}${h.kind === "table" ? " (table)" : ""} | ${h.snippet.replace(/[«»]/g, "")} <${h.url ?? ""}>`).join("\n") || "No matches."),
        summary: `${hits.length} matches`,
      };
    }
    case "list_ir_documents": {
      const t = String(args.ticker).toUpperCase();
      const idx = await qc.fetchQuery(storeIndexQuery(t)).catch(() => null);
      if (!idx) return { output: `No stored IR documents for ${t}.`, summary: "none" };
      const needle = String(args.query ?? "").trim().toLowerCase();
      const rows = idx.documents
        .filter((d) => !args.doc_type || d.doc_type === args.doc_type)
        .filter((d) => !needle || `${d.title ?? ""} ${d.fiscal_label ?? ""}`.toLowerCase().includes(needle))
        .sort((a, b) => (b.published ?? b.period_end ?? "").localeCompare(a.published ?? a.period_end ?? ""))
        .slice(0, 60);
      return {
        output: clip(
          rows
            .map((d) => `${d.id} | ${d.doc_type ?? "other"} | ${d.fiscal_label ?? ""} | period ${d.period_end ?? "?"} | published ${d.published ?? "?"} | ${d.pages ?? "?"}pp | ${(d.title ?? "").split("||")[0].slice(0, 100)} | ${d.text_path ? "text" : "no text"} <${d.url}>`)
            .join("\n") || "No documents match.",
        ),
        summary: `${rows.length} of ${idx.documents.length} documents`,
      };
    }
    case "read_ir_document": {
      const t = String(args.ticker).toUpperCase();
      const idx = await qc.fetchQuery(storeIndexQuery(t));
      const d = idx.documents.find((x) => x.id === String(args.doc_id));
      if (!d) return { output: `Unknown document ${args.doc_id} for ${t}; call list_ir_documents first.`, summary: "not found" };
      const pages = await storeText(d);
      const head = `${(d.title ?? "").split("||")[0]} (${d.doc_type ?? "document"}, ${d.fiscal_label ?? d.period_end ?? ""}) <${d.url}>`;
      if (args.query) {
        const hits = passages(pages, String(args.query));
        return { output: clip(`${head}\n` + (hits.map((h) => `[page ${h.page}] ${h.text}`).join("\n---\n") || `No match for "${args.query}".`)), summary: `${hits.length} passages` };
      }
      return { output: clip(`${head}\n` + pages.map((p, i) => `[page ${i + 1}] ${p}`).join("\n")), summary: `${pages.length} pages` };
    }
    case "get_treasury_auctions": {
      const a = await qc.fetchQuery(auctionsQuery);
      const reads = readAuctions(a.auctions).filter((r) => !args.term || r.term === args.term).slice(0, 25);
      return { output: clip(reads.map((r) => `${r.date} ${r.term} ${r.type} ${r.cusip} yield ${r.rate}% btc ${r.btc} (avg ${r.avgBtc?.toFixed(2)}) indirect ${r.indirect}% (avg ${r.avgIndirect?.toFixed(1)}) dealers ${r.dealer}% (avg ${r.avgDealer?.toFixed(1)}) → ${r.verdict ?? "n/a"} ${r.score?.toFixed(1) ?? ""}`).join("\n") + `\nSource: ${a.sourceUrl}`), summary: `${reads.length} auctions` };
    }
    case "get_industry_workup": {
      const overview = await qc.fetchQuery(sectorOverviewQuery);
      return { output: industryWorkup(String(args.target), overview, COVERAGE), summary: "Industry evidence and analyst checks" };
    }
    case "get_company_dossier": {
      const t = String(args.ticker).toUpperCase();
      const since = new Date(Date.now() - 365 * 86400_000).toISOString().slice(0, 10);
      const [d, links, alt, sig, ideas, f144, review, computed] = await Promise.all([
        dataset(qc, t),
        qc.fetchQuery(supplyLinksQuery),
        readAlt<AltRow>("dataset,kind,date,title,value,unit,source_url", (q) => q.eq("ticker", t).eq("kind", "event").gte("date", since).order("date", { ascending: false }).limit(60), qc).catch(() => [] as AltRow[]),
        supabase.from("supply_signals").select("kind,title,detail,impact,quote,filed,form,accn,url").eq("ticker", t).order("filed", { ascending: false }).limit(40),
        qc.fetchQuery(setupsQuery).catch(() => null),
        partnerFile<Form144File>(`form144/${t}.json`).catch(() => null),
        partnerFile<CommentsFile>(`comments/${t}.json`).catch(() => null),
        computedDigest(qc, t).catch(() => [] as string[]),
      ]);
      const out: string[] = [`DOSSIER ${t}: everything FiledUnder knows, last 12 months`];
      const u = (await qc.fetchQuery(universeQuery)).companies.find((c) => c.ticker === t);
      if (u) out.push(`SNAPSHOT: ${JSON.stringify(flatUniverse([u])[0]).slice(0, 600)}`);
      out.push("FILINGS:", ...d.filings.filter((f) => f.filed >= since).slice(0, 15).map((f) => `${f.filed} ${f.form} ${f.desc ?? ""} ${f.items ? `items ${f.items}` : ""} accn ${f.accn}`));
      out.push("INSIDERS (open market):", ...d.insiders.filter((x) => (x.code === "P" || x.code === "S") && x.date >= since).slice(0, 12).map((x) => `${x.date} ${x.owner} (${x.role}) ${x.code === "P" ? "BUY" : "SELL"} ${x.shares} @ ${x.price ?? "?"}${x.plan10b5 ? " 10b5-1" : ""} accn ${x.accn}`));
      const f144bad = suspectNotices(f144?.notices ?? []);
      const f144s = f144 ? adjustedSummary(f144, f144bad) : null;
      if (f144?.notices.length)
        out.push(
          `PROPOSED INSIDER SALES (Form 144; open = no matching Form 4 sale yet): open $${Math.round(f144s!.open.value).toLocaleString()} · 90d ${f144s!.d90.n} notices $${Math.round(f144s!.d90.value).toLocaleString()}${f144bad.size ? " (totals exclude notices whose stated value is a filer typo)" : ""}`,
          ...f144.notices.slice(0, 10).map((n) => `${n.filed} ${n.person ?? "?"} (${n.relationship ?? "affiliate"}) $${Math.round(n.value ?? 0).toLocaleString()}${f144bad.has(n.accession) ? ` [STATED VALUE IS A FILER TYPO: ${n.shares ?? "?"} shares; do not cite the dollar figure]` : ""} sale ~${n.sale_date ?? "?"} ${n.plan ? `10b5-1 adopted ${n.plan_adopted[0] ?? "?"}` : "no plan"} [${n.status}] <${n.url ?? ""}>`),
        );
      if (review?.threads.length)
        out.push(
          "SEC COMMENT LETTERS:",
          ...review.threads.slice(0, 4).map((th) => `${th.first}..${th.last} ${th.form ?? ""} ${th.period ?? ""} [${th.status}] topics: ${th.topics.map((k) => review.topics[k] ?? k).join(", ") || "n/a"}; ${th.letters.flatMap((l) => l.comments ?? []).slice(0, 3).map((c) => `"${c.text.slice(0, 160)}"`).join(" ")} <${th.letters[0]?.url ?? ""}>`),
        );
      out.push("ALT DATA EVENTS:", ...alt.map((r: any) => `${r.date} [${r.dataset}] ${r.title}${r.value != null ? ` = ${fmtAlt(r.value, r.unit)}` : ""} <${r.source_url}>`));
      out.push("SUPPLY-CHAIN INTEL (verbatim-verified):", ...(sig.data ?? []).map((r: any) => `${r.filed ?? ""} [${r.kind}/${r.impact}] ${r.title}: "${String(r.quote).slice(0, 220)}" ${r.accn ? `accn ${r.accn}` : r.url ?? ""}`));
      const g = focusGraph(t, links, Object.fromEntries(COVERAGE.map((c) => [c.ticker, c.shortName])));
      out.push(`SUPPLY LINKS: ${g.slice(0, 25).map((n) => `${n.relation}:${n.name}${n.links[0].share_pct != null ? `(${n.links[0].share_pct}%)` : ""}${(n.links[0] as RiskLink).single_source ? "[single-source]" : ""}`).join("; ")}`);
      // Nightly setups (setup_results) replace the retired bundled signals.json.
      const myIdeas = (ideas?.setups ?? []).filter((i) => i.ticker === t);
      if (myIdeas.length) out.push(`RULE-BASED SETUPS (as of ${ideas!.asOf}):`, ...myIdeas.map((i) => JSON.stringify(i).slice(0, 400)));
      // Computed layer first in the output so truncation never drops it.
      const company = coverageOf(t);
      if (company) out.splice(1, 0, `INDUSTRY CHECKS (research questions): ${industryMethod(company.sector, company.group, company.industry)}`);
      if (computed.length) out.splice(2, 0, ...computed);
      return { output: clip(out.join("\n")), summary: `dossier for ${t}`, refs: d.filings.slice(0, 3).map((f) => ({ ticker: t, accn: f.accn, doc: f.doc, label: f.form })) };
    }
    case "get_kpis": {
      // Two corpora: the pipeline's KPI files and this site's own deep reads (the IR page's payload).
      // The IR page shows whichever covers more; follow the same choice, falling back when one has no match.
      const t = String(args.ticker).toUpperCase();
      const freq: IrFreq = args.frequency === "annual" ? "y" : args.frequency === "monthly" ? "m" : "q";
      const [partner, ir] = await Promise.all([
        freq === "m" ? Promise.resolve(null) : getKpis(qc, args).catch(() => null),
        qc.fetchQuery({ queryKey: irPageKey(t), queryFn: () => loadIrPage(t), staleTime: 5 * 60_000 }).catch(() => null),
      ]);
      const pay = ir?.payload?.series.length ? ir.payload : null;
      const partnerEmpty = !partner || /^No (document-extracted KPIs|.+ KPI matches)/.test(partner.output);
      const own = () => {
        const r = irSearch(pay!, { ticker: t, query: args.query ? String(args.query) : null, freq, periods: Number(args.periods) || undefined, maxItems: Number(args.max_items) || undefined });
        return { output: r.output, summary: args.query ? `${r.matched} ${t} IR series` : `${t} IR map`, ok: !args.query || r.matched > 0 };
      };
      if (pay && (ir?.source !== "partner" || partnerEmpty)) {
        const r = own();
        if (r.ok || partnerEmpty) return { output: clip(r.output), summary: r.summary };
      }
      if (partner) return { output: partner.output, summary: partner.summary };
      return { output: `No document-extracted KPIs for ${t} yet. Use get_filing_detail or get_financials (XBRL) instead.`, summary: "no KPIs" };
    }
    case "get_setups": {
      const f = await qc.fetchQuery(setupsQuery);
      const family = typeof args.family === "string" ? (args.family as Family) : null;
      return {
        output: setupsText(f, { ticker: args.ticker ? String(args.ticker) : null, family, includeWatch: args.include_watch !== false, max: Number(args.max) || undefined }),
        summary: args.ticker ? `setups on ${String(args.ticker).toUpperCase()}` : `setups ${f.asOf}`,
      };
    }
    case "get_autopilots": {
      const l = await qc.fetchQuery(botsQuery);
      const views: BotView[] = l.bots.map((b) => ({
        id: b.id,
        name: b.name,
        house: b.user_id == null,
        status: b.status,
        capital: b.capital,
        startedOn: b.started_on,
        lastAsOf: b.last_as_of,
        lastError: b.last_error,
        description: b.description,
        stats: botStats(b.capital, l.equity.get(b.id) ?? [], l.closed.get(b.id) ?? []),
        open: l.active.get(b.id)?.length ?? 0,
      }));
      return { output: botsText(views), summary: `${views.length} autopilots` };
    }
    case "get_kpi_signals": {
      const r = await getKpiSignals(qc, args);
      return { output: r.output, summary: r.summary };
    }
    case "get_earnings_workup": {
      const r = await getEarningsWorkup(qc, args);
      return { output: r.output, summary: r.summary };
    }
    case "get_data_coverage": {
      const ticker = String(args.ticker ?? "").toUpperCase();
      const cov = await qc.fetchQuery(companyCoverageQuery(ticker));
      const r = coverageText(ticker, coverageOf(ticker)?.shortName, cov.rows, cov.checked);
      return { output: r.output, summary: r.summary };
    }
    case "get_earnings_season": {
      const r = await getEarningsSeason(qc, args);
      return { output: r.output, summary: r.summary };
    }
    case "get_quant_profile": {
      const r = await getQuantProfile(qc, args);
      return { output: r.output, summary: r.summary };
    }
    case "get_call_analysis": {
      const r = await getCallAnalysis(qc, args);
      return { output: r.output, summary: r.summary };
    }
    case "get_call_themes": {
      const r = await getCallThemes(qc, args);
      return { output: r.output, summary: r.summary };
    }
    case "get_trial_catalysts": {
      const r = await getTrialCatalysts(qc, args);
      return { output: r.output, summary: r.summary };
    }
    case "get_analyst_track_record": {
      const r = await getAnalystTrackRecord(qc, args);
      return { output: r.output, summary: r.summary };
    }
    case "search_doc_tables": {
      const r = await searchDocTables(qc, args);
      return { output: r.output, summary: r.summary };
    }
    case "get_supply_chain": {
      const t = String(args.ticker).toUpperCase();
      const includeDisclosures = (!args.flow || args.flow === "all") && args.relation !== "partner" && args.relation !== "competitor";
      const [links, u, disclosures] = await Promise.all([qc.fetchQuery(supplyLinksQuery), qc.fetchQuery(universeQuery),
        includeDisclosures ? qc.fetchQuery(disclosureQuery(t)).catch(() => null) : Promise.resolve(null)]);
      const names = Object.fromEntries(COVERAGE.map((c) => [c.ticker, c.shortName]));
      const revenue = Object.fromEntries(u.companies.map((c) => [c.ticker, c.revenueTTM ?? undefined]));
      const g = focusGraph(t, links, names).filter((n) => !args.relation || n.relation === args.relation);
      // verified claims only (read.ts): stated flows by kind, other figures marked "not a flow", sole source vs stated dependency
      const lines = g.slice(0, 60).map((n) => supplyNodeLine(t, n, revenue));
      // End-to-end chain (suppliers' suppliers → … → customers' customers) incl. XBRL-tagged shares.
      const tagged = await qc.fetchQuery(taggedSharesQuery).catch(() => []);
      const flow = (["making", "selling", "tech"].includes(String(args.flow)) ? args.flow : "all") as ChainFlow;
      const product = typeof args.product === "string" ? args.product : "";
      const chain = args.relation === "partner" || args.relation === "competitor" ? null : buildChain(t, links, tagged, names, revenue, { depth: args.depth === 3 ? 3 : args.depth === 1 ? 1 : 2, flow, product });
      const releases = disclosures ? disclosureEvidence(t, disclosures, args.relation, product, args.depth)
        : includeDisclosures ? "Issuer disclosures are temporarily unavailable." : "";
      const body = [`Open in the app: ${supplyHref({ t })}`, releases, lines.join("\n") || `No named filing links for ${t}.`, chain && chain.edges.length ? chainText(chain) : ""].filter(Boolean).join("\n\n");
      return { output: clip(body), summary: `${g.length} links for ${t}${chain ? ` · ${chain.nodes.length - 1} in the chain` : ""}`, refs: g.slice(0, 5).map((n) => ({ ticker: n.links[0].ticker, accn: n.links[0].accn, label: n.name })) };
    }
    case "simulate_supply_shock": {
      const t = String(args.ticker).toUpperCase();
      const shock = Math.max(1, Math.min(100, Number(args.shock_pct) || 20)) / 100;
      const [links, u] = await Promise.all([qc.fetchQuery(supplyLinksQuery), qc.fetchQuery(universeQuery)]);
      const names = Object.fromEntries(COVERAGE.map((c) => [c.ticker, c.shortName]));
      const revenue = Object.fromEntries(u.companies.map((c) => [c.ticker, c.revenueTTM ?? undefined]));
      const r = simulateShock(t, shock, links, names, revenue);
      const lines = r.slice(0, 30).map((i) => `${i.name}${i.ticker ? ` (${i.ticker})` : ""} | ${i.channel} | ${i.severity} | hop ${i.hop}${i.revenuePct != null ? ` | ${(i.revenuePct * 100).toFixed(2)}% of revenue` : ""}${i.dollars != null ? ` ≈$${(i.dollars / 1e6).toFixed(0)}M` : ""} | path ${i.path.join(" → ")} | source ${i.link.ticker} ${i.link.form} ${i.link.accn}`);
      return { output: `Shock: ${names[t] ?? t} −${shock * 100}%. Mechanical estimate from stated shares and stated flows on trade links only (financing, acquisition and regulator ties are left out). Open it: ${supplyHref({ t, tab: "shock" })}\n${lines.join("\n") || "No linked companies."}`, summary: `${r.length} companies affected` };
    }
    case "navigate_to": {
      const page = String(args.page);
      const t = typeof args.ticker === "string" ? args.ticker.toUpperCase() : "";
      const mk = PAGE_PATH[page];
      if (!mk) throw new Error(`Unknown page ${page}`);
      if (/^(company|financials|segments|valuation|filings|insiders|calls|ir)$/.test(page) && !coverageOf(t)) throw new Error(`${t || "A ticker"} is required and must be covered`);
      const href = mk(t);
      if (!ctx.navigate) return { output: "Navigation is only available in the side-panel assistant. Give the user this link instead: " + href, summary: href };
      ctx.navigate(href);
      return { output: `Opened ${href} for the user. Opening a page is not the answer: wait for it, call get_page_context, then point at what the user asked for with guide or highlight before you reply.`, summary: href };
    }
    case "start_tour": {
      window.dispatchEvent(new CustomEvent("fu:tour"));
      return { output: "The guided tour is now open for the user. Tell them in one line they can press Next to step through it.", summary: "Started the tour" };
    }
    case "open_shortcuts": {
      window.dispatchEvent(new CustomEvent("fu:shortcuts"));
      return { output: "The keyboard shortcuts sheet is open. Mention ⌘K search, ⌘J assistant, G then D, C, O, R, F or M, and ? for this sheet.", summary: "Opened shortcuts" };
    }
    case "get_page_context": {
      const main = agentRoot();
      const text = (main?.innerText ?? "").replace(/\n{2,}/g, "\n").slice(0, 6000);
      const sections = outline(main);
      const map = pageMap(main);
      return {
        output: `URL: ${location.pathname}${location.search}\nTitle: ${document.title}\nSections (targets for guide/scroll_to/highlight/read_section): ${sections.join(" · ") || "none found"}\nComponents, top to bottom (what each holds, its controls and which are on, where it is):\n${map.join("\n") || "none found"}\nVisible content:\n${text}`,
        summary: location.pathname,
      };
    }
    case "get_coverage": {
      const u = await qc.fetchQuery(universeQuery);
      const lines = u.companies.map(
        (c) =>
          `${c.ticker} ${c.name} | ${c.industry} | FY ends ${c.fiscalYearEnd} | revenue TTM ${fmtVal(c.revenueTTM ?? NaN, "usd")} | net income TTM ${fmtVal(c.netIncomeTTM ?? NaN, "usd")} | FCF TTM ${fmtVal(c.fcfTTM ?? NaN, "usd")} | gross margin TTM ${fmtVal(c.grossMarginTTM ?? NaN, "pct")} | rev growth (latest qtr YoY) ${fmtVal(c.revenueGrowthYoY ?? NaN, "pct")} | last filing ${c.lastFiling?.form} ${c.lastFiling?.filed}`,
      );
      return { output: lines.join("\n"), summary: `${u.companies.length} covered companies` };
    }
    case "get_financials": {
      // The statements the Financials tab shows: served periods plus any read at view time from newer 10-Q/10-K filings.
      return getFinancials(qc, await dataset(qc, String(args.ticker)), args);
    }
    case "get_segments": {
      const d = await dataset(qc, String(args.ticker));
      const annual = args.frequency !== "quarterly";
      const facts = d.segments.filter((s) => {
        if (!s.start) return false;
        const days = durationDays(s.start, s.end);
        return annual ? days > 350 && days < 380 : days > 80 && days < 100;
      });
      const groups = new Map<string, string[]>();
      const ends = [...new Set(facts.map((f) => f.end))].sort().slice(-6);
      for (const f of facts.filter((x) => ends.includes(x.end))) {
        const k = `${f.axisLabel} · ${f.metric}`;
        const arr = groups.get(k) ?? [];
        arr.push(`${f.label} ${f.start}→${f.end}: ${fmtVal(f.value, "usd")} (filing:${d.profile.ticker}:${f.accn})`);
        groups.set(k, arr);
      }
      const out = [...groups.entries()].map(([k, v]) => `## ${k}\n${[...new Set(v)].join("\n")}`).join("\n\n");
      return { output: clip(out || "No segment facts found."), summary: `${d.profile.ticker} ${annual ? "annual" : "quarterly"} segments` };
    }
    case "get_filing_detail": {
      const section = (args.section as DetailSection | null) ?? null;
      if (!args.ticker) {
        const { data, error } = await supabase
          .from("xbrl_concentration")
          .select("ticker, form, period_end, kind, benchmark, label, pct, accn, counterparty")
          .in("kind", ["customer", "supplier"])
          .order("pct", { ascending: false })
          .limit(400);
        if (error) throw error;
        const seen = new Set<string>();
        const rows = (data ?? []).filter((r) => {
          const k = `${r.ticker}|${r.kind}|${r.benchmark}|${r.label}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        const lines = rows.slice(0, 60).map((r) => `${r.ticker} · ${r.kind} ${r.label}${r.counterparty ? ` (= ${r.counterparty})` : ""} · ${(Number(r.pct) * 100).toFixed(1)}% of ${r.benchmark} · ${r.form} ${r.period_end} (filing:${r.ticker}:${r.accn})`);
        return { output: clip(`Largest single-customer and supplier concentrations tagged in covered companies' latest 10-K/10-Q filings (newest filing per company, highest share first):\n${lines.join("\n") || "None stored yet."}`), summary: "cross-company concentration" };
      }
      const t = String(args.ticker).toUpperCase();
      const stored = await qc.fetchQuery(filingDetailQuery(t));
      if (!stored) return { output: `Filing detail for ${t} has not been read yet.`, summary: `no filing detail for ${t}` };
      let text = detailText(stored, { section, quarterly: args.filing === "quarterly" });
      if (!section || section === "concentration") {
        const named = await qc.fetchQuery(namedByQuery(t)).catch(() => []);
        if (named.length) text += `\n### Named by other covered companies\n${named.map((r) => `${r.ticker} reports ${r.label} as a ${r.kind} at ${(Number(r.pct) * 100).toFixed(1)}% of ${r.benchmark} (${r.form} ${r.period_end}, filing:${r.ticker}:${r.accn})`).join("\n")}`;
      }
      const d = (args.filing === "quarterly" ? stored.quarterly : stored.annual) ?? stored.annual ?? stored.quarterly;
      return { output: clip(text), summary: `${t} filing detail${section ? ` · ${section}` : ""}`, refs: d ? [{ ticker: t, accn: d.accn, doc: d.doc, label: d.form }] : undefined };
    }
    case "get_plant_hazards": {
      const t = args.ticker ? String(args.ticker).toUpperCase() : null;
      const r = await getPlantHazards({ data: { ticker: t } });
      const head = `Checked ${r.asOf} against ${r.plants} EPA TRI plants (${r.plantYear} list) of covered companies.${r.errors.length ? ` Feeds not reachable: ${r.errors.join(", ")}.` : ""} Warnings are not reported outages.`;
      if (!r.companies.length) return { output: `${head}\n${t ? `No live NWS warning or recent M4.5+ quake at ${t}'s listed plants.` : "No covered plant is under an active warning or near a recent quake."}`, summary: "no plants under warnings" };
      const kinds = r.kinds.map((k) => `${k.kind}: ${k.plants} plants / ${k.companies} companies`).join("; ");
      const lines = r.companies.slice(0, t ? 1 : 40).map((c) => {
        const ps = c.plants.slice(0, t ? 40 : 6).map((p) => `  - ${p.n} (${p.c}, ${p.s}): ${p.hazards.map((h) => `${h.event}${h.distanceKm != null ? ` ${h.distanceKm} km away` : ""}${h.ends ? ` until ${h.ends}` : ""} [${h.by}] ${hazardLink(h, p)}`).join("; ")}`);
        return `${c.ticker} — ${c.plants.length} plant(s): ${c.kinds.join(", ")}\n${ps.join("\n")}${c.plants.length > ps.length ? `\n  - …${c.plants.length - ps.length} more` : ""}`;
      });
      const n = r.companies.reduce((a, c) => a + c.plants.length, 0);
      return { output: `${head}\n${t ? "" : `By hazard: ${kinds}\n${r.companies.length} companies affected${r.companies.length > 40 ? " (top 40 shown)" : ""}.\n`}${lines.join("\n")}`, summary: t ? `${n} ${t} plants under warnings` : `${r.companies.length} companies, ${n} plants under warnings` };
    }
    case "get_options": {
      const t = args.ticker ? String(args.ticker).toUpperCase() : "";
      if (t) {
        const [rows, ds, px, cal] = await Promise.all([
          qc.fetchQuery(optionsHistoryQuery(t)),
          qc.fetchQuery(companyQuery(t)).catch(() => null),
          qc.fetchQuery(pricesQuery(t, "5y")).catch(() => null),
          qc.fetchQuery(earningsIndexQuery).catch(() => null),
        ]);
        const releases = ds?.earningsReleases ?? [];
        const bars = px?.bars ?? [];
        const calDate = cal?.companies.find((c) => c.ticker === t)?.next_earnings ?? null;
        const ne = releases.length ? nextEarnings(calDate, releases.map((r) => r.filed), todayIso()) : null;
        const history = quoteHistory(bars, releases, rows[0]?.date);
        const text = optionsCompanyText(t, rows, { report: ne ? { date: ne.date, estimated: ne.estimated } : null, pastMoves: history.reactions.map((r) => r.move), realized: history.realized });
        return { output: clip(text), summary: `${t} options market` };
      }
      const [board, uni, cal] = await Promise.all([qc.fetchQuery(optionsBoardQuery), qc.fetchQuery(universeQuery), qc.fetchQuery(earningsIndexQuery).catch(() => null)]);
      const sort = (["iv", "iv_rank", "iv_change", "put_call", "volume", "skew", "earnings"].includes(String(args.sort)) ? args.sort : "iv") as OptionsSort;
      const earnings = new Map((cal?.companies ?? []).filter((c) => c.next_earnings).map((c) => [c.ticker, c.next_earnings!]));
      const text = optionsBoardText(board, { sort, limit: Math.min(100, Number(args.limit) || 30), names: new Map(uni.companies.map((c) => [c.ticker, c.name])), earnings });
      return { output: clip(text), summary: `options ranked by ${sort.replace("_", " ")}` };
    }
    case "get_exposures": {
      const uni = await qc.fetchQuery(universeQuery);
      const names = new Map(uni.companies.map((c) => [c.ticker, c.name]));
      const limit = Math.min(120, Number(args.limit) || 40);
      if (args.view === "deposits") {
        const dep = await qc.fetchQuery(depositsByStateQuery());
        if (!dep.latest) return { output: "FDIC deposit data has not been imported yet.", summary: "no deposit data" };
        const st = String(args.region ?? "").toUpperCase();
        return { output: clip(stateDepositsText(dep.rows, dep.latest, st, names, limit)), summary: `${st} deposits by bank` };
      }
      const index = await qc.fetchQuery(exposureIndexQuery);
      if (!index) return { output: "The exposure index has not been built yet.", summary: "no exposure index" };
      if (args.view === "company") {
        const t = String(args.ticker ?? "").toUpperCase();
        const dep = await qc.fetchQuery(depositsByStateQuery()).catch(() => null);
        const states = dep ? bankStatesText(dep.rows, t) : null;
        return { output: clip([companyExposureText(index, t, names), states].filter(Boolean).join("\n")), summary: `${t} exposures` };
      }
      if (args.view === "insurers") {
        const industries = new Map(uni.companies.map((c) => [c.ticker, c.industry]));
        const sort = (["premiums", "growth", "loss_ratio", "reserve_development"].includes(String(args.sort)) ? args.sort : "premiums") as InsurerSort;
        return { output: clip(insurersText(index, names, industries, { sort, limit })), summary: `insurers by ${sort.replace("_", " ")}` };
      }
      if (args.view === "lenders") {
        const industries = new Map(uni.companies.map((c) => [c.ticker, c.industry]));
        const sort = (["loans", "nco", "allowance", "nonaccrual", "growth"].includes(String(args.sort)) ? args.sort : "loans") as "loans" | "nco" | "allowance" | "nonaccrual" | "growth";
        return { output: clip(lendersText(index, names, industries, { sort, limit })), summary: `lenders by ${sort}` };
      }
      const region = String(args.region ?? "");
      return { output: clip(regionText(index, region, names, limit)), summary: `${region} revenue exposure` };
    }
    case "list_filings": {
      const d = await dataset(qc, String(args.ticker));
      const forms = (args.forms as string[] | null)?.map((f) => f.toUpperCase());
      const list = d.filings.filter((f) => !forms || forms.includes(f.form.toUpperCase())).slice(0, Math.min(40, Number(args.limit) || 15));
      return {
        output: list.map((f) => `${f.accn} | ${f.form}${f.items ? ` items ${f.items}` : ""} | period ${f.report ?? "–"} | filed ${f.filed} | primary doc ${f.doc}`).join("\n") +
          (d.earningsReleases.length ? `\nEarnings press releases (8-K exhibit 99.1):\n${d.earningsReleases.slice(0, 6).map((r) => `${r.accn} | filed ${r.filed} | document ${r.doc}`).join("\n")}` : ""),
        summary: `${list.length} ${d.profile.ticker} filings`,
      };
    }
    case "read_filing": {
      const d = await dataset(qc, String(args.ticker));
      const accn = String(args.accession);
      const filing = d.filings.find((f) => f.accn === accn);
      const docName = (args.document as string | null) || filing?.doc;
      if (!docName) throw new Error(`Unknown accession ${accn} for ${d.profile.ticker}; call list_filings first.`);
      const res = await getFilingDocument({ data: { cik: String(Number(d.profile.cik)), accn, doc: docName } });
      const text = htmlToText(res.html);
      const q = String(args.query ?? "").trim().toLowerCase();
      const lower = text.toLowerCase();
      const windows: string[] = [];
      let from = 0;
      const terms = q ? [q, ...q.split(/\s+/).filter((w) => w.length > 4)] : [];
      for (const term of terms) {
        from = 0;
        while (windows.length < 6) {
          const i = lower.indexOf(term, from);
          if (i < 0) break;
          windows.push(text.slice(Math.max(0, i - 500), i + 1100));
          from = i + 1600;
        }
        if (windows.length) break;
      }
      const out = `${filing?.form ?? "Filing"} ${accn} (${docName}), filed ${filing?.filed ?? "?"}, ${text.length.toLocaleString()} characters. Cite as filing:${d.profile.ticker}:${accn}${args.document ? `:${docName}` : ""}\n\n${
        windows.length ? windows.map((w, i) => `--- passage ${i + 1} ---\n${w}`).join("\n\n") : `No match for "${q}". Opening text:\n${text.slice(0, 5000)}`
      }`;
      return {
        output: clip(out),
        summary: `${d.profile.ticker} ${filing?.form ?? ""}: "${q}" (${windows.length} passages)`,
        refs: [{ ticker: d.profile.ticker, accn, doc: args.document ? docName : undefined, label: `${filing?.form ?? "Filing"} ${filing?.filed ?? ""}` }],
      };
    }
    case "search_filings": {
      const t = args.ticker ? coverageOf(String(args.ticker)) : undefined;
      const r = await searchFilings({ data: { q: String(args.query).slice(0, 200), ciks: t ? companyCiks(t) : undefined } });
      return {
        output: `${r.total} documents match.\n` + r.hits.map((h) => `${h.company} | ${h.form} | filed ${h.filed} | accession ${h.accn} | doc ${h.doc} | ${h.description ?? ""}`).join("\n"),
        summary: `"${args.query}": ${r.total.toLocaleString()} hits`,
      };
    }
    case "get_price_history": {
      const sym = String(args.symbol).toUpperCase();
      const p = await qc.fetchQuery(pricesQuery(sym, (args.range as Range) ?? "1y", "1d"));
      const c = p.bars.map((b) => b[5]);
      if (c.length < 5) throw new Error(`No price history for ${sym}`);
      const s50 = sma(c, 50).at(-1);
      const s200 = sma(c, 200).at(-1);
      const monthly: string[] = [];
      let lastMonth = "";
      for (const b of p.bars) {
        const m = b[0].slice(0, 7);
        if (m !== lastMonth) {
          monthly.push(`${b[0]}: ${b[4].toFixed(2)}`);
          lastMonth = m;
        }
      }
      const pct = (x: number | null | undefined) => (x == null ? "n/a" : `${(x * 100).toFixed(1)}%`);
      const out = `${sym} (${p.source === "yahoo-live" ? "live Yahoo Finance" : "snapshot"}), ${p.bars[0][0]} → ${p.bars.at(-1)![0]}. Last close ${p.bars.at(-1)![4].toFixed(2)}.
Returns: 1M ${pct(pctChangeOver(c, 21))}, 3M ${pct(pctChangeOver(c, 63))}, 6M ${pct(pctChangeOver(c, 126))}, period ${pct(c.at(-1)! / c[0] - 1)}.
Annualized volatility ${pct(annualizedVol(returns(c)))}, max drawdown ${pct(maxDrawdown(c))}. 50-day SMA ${s50?.toFixed(2) ?? "n/a"}, 200-day SMA ${s200?.toFixed(2) ?? "n/a"}.
High ${Math.max(...p.bars.map((b) => b[2])).toFixed(2)}, low ${Math.min(...p.bars.map((b) => b[3])).toFixed(2)}.
Month-start closes:\n${monthly.join("\n")}`;
      return { output: clip(out), summary: `${sym} ${args.range} price history` };
    }
    case "get_quotes": {
      const syms = (args.symbols as string[]).slice(0, 10).map((s) => s.toUpperCase());
      const r = await qc.fetchQuery(quotesQuery(syms));
      return {
        output: r.quotes.map((q) => `${q.symbol}: ${q.price.toFixed(2)} (${(q.changePct * 100).toFixed(2)}% today) as of ${q.marketTime ?? "n/a"}`).join("\n"),
        summary: syms.join(", "),
      };
    }
    case "get_insider_trades": {
      const d = await dataset(qc, String(args.ticker));
      const list = d.insiders.filter((t) => !args.open_market_only || t.code === "P" || t.code === "S").slice(0, Math.min(40, Number(args.limit) || 20));
      return {
        output: list
          .map((t) => `${t.date} | ${t.owner} (${t.role}) | code ${t.code} | ${t.acquired ? "+" : "-"}${t.shares.toLocaleString()} sh @ ${t.price ?? "n/a"} | owned after ${t.ownedAfter?.toLocaleString() ?? "n/a"} | ${t.plan10b5 ? "10b5-1 plan" : ""} | filing:${d.profile.ticker}:${t.accn}`)
          .join("\n"),
        summary: `${list.length} ${d.profile.ticker} insider transactions`,
      };
    }
    case "get_macro": {
      const id = String(args.series_id).toUpperCase();
      const def = macroDef(id) ?? { id, title: id, units: "", frequency: "", source: `https://fred.stlouisfed.org/series/${id}` };
      const years = Math.max(1, Math.min(30, Number(args.years) || 5));
      const since = new Date(Date.now() - years * 365.25 * 86400000).toISOString().slice(0, 10);
      const s = await qc.fetchQuery(macroQuery({ ...def, since }));
      const obs = s.observations;
      const step = Math.max(1, Math.floor(obs.length / 60));
      const sampled = obs.filter((_, i) => i % step === 0 || i === obs.length - 1);
      return {
        output: clip(`${s.title || id} (${s.units}, ${s.frequency}). Source: ${def.source}\nLatest ${obs.at(-1)?.[0]}: ${obs.at(-1)?.[1]}\n${sampled.map(([d, v]) => `${d}: ${v}`).join("\n")}`),
        summary: `${id}, ${years}y`,
      };
    }
    case "get_news": {
      const r = await qc.fetchQuery(newsQuery(String(args.query).slice(0, 60))).catch(() => null);
      if (!r || !r.items.length)
        return {
          output: "The headline feed is unavailable or returned nothing right now. Use web_search for recent news coverage instead.",
          summary: `No feed headlines for "${args.query}". Switching to web search`,
        };
      return {
        output: r.items.map((n) => `${n.publishedAt.slice(0, 10)} | ${n.publisher} | ${n.title} | ${n.link}`).join("\n"),
        summary: `${r.items.length} headlines for "${args.query}"`,
      };
    }
    case "web_research": {
      const r = await webSearch({
        data: {
          query: String(args.query).slice(0, 400),
          topic: (args.topic as "general" | "news" | "finance") ?? "general",
          days: typeof args.days === "number" ? Math.min(365, Math.max(1, args.days)) : undefined,
          maxResults: 8,
        },
      });
      if (!r.results.length) return { output: `No web results${"error" in r && r.error ? ` (${r.error})` : ""}. Try web_search.`, summary: `No results for "${args.query}"` };
      return {
        output: clip(r.results.map((x, i) => `[${i + 1}] ${x.title}\n${x.url}${x.publishedAt ? ` · ${x.publishedAt}` : ""}\n${x.content}`).join("\n\n")),
        summary: `${r.results.length} web results for "${args.query}"`,
      };
    }
    case "get_earnings_call": {
      const t = String(args.ticker).toUpperCase();
      if (!coverageOf(t)) return { output: `${t} is not in coverage; use web_research for its transcript.`, summary: `${t} not covered` };
      const list = await qc.fetchQuery({ queryKey: ["earnings-calls", t], queryFn: () => listEarningsCalls({ data: { ticker: t } }), staleTime: 6 * 3600_000 });
      if (!list.calls.length) return { output: `No transcripts found for ${t}${list.error ? ` (${list.error})` : ""}. Try web_research.`, summary: `No transcripts for ${t}` };
      const want = typeof args.quarter === "string" ? args.quarter.trim().toUpperCase().replace(/\s+/g, " ") : "";
      const call = (want && list.calls.find((c) => (c.quarter ?? "").toUpperCase() === want)) || list.calls[0];
      const r = await qc.fetchQuery({ queryKey: ["transcript", call.url], queryFn: () => getEarningsTranscript({ data: { ticker: t, url: call.url } }), staleTime: Infinity });
      const tr = r.transcript;
      if (!tr) return { output: `Couldn't read the ${call.quarter ?? ""} transcript (${r.error ?? "unknown error"}). Source: ${call.url}`, summary: "Couldn't read transcript" };
      const who = new Map(tr.speakers.map((sp) => [sp.name, sp.kind === "analyst" ? `${sp.firm ?? "analyst"}` : (sp.role ?? sp.kind)]));
      const section = args.section === "prepared" || args.section === "qa" ? args.section : "all";
      const q = typeof args.query === "string" ? args.query.trim().toLowerCase() : "";
      let turns = tr.turns.filter((x) => x.kind !== "operator" && (section === "all" || x.section === section));
      if (q) {
        const words = q.split(/\s+/).filter((w) => w.length > 2);
        turns = turns.filter((x) => {
          const l = x.text.toLowerCase();
          return l.includes(q) || (words.length > 1 && words.every((w) => l.includes(w)));
        });
      }
      const head = [
        `${tr.title} — ${tr.date ?? ""} — ${tr.stored?.kind === "vendor" ? `transcript from ${tr.source} (a data vendor, not the company's own publication)` : tr.url}`,
        `Speakers: ${tr.speakers.filter((s) => s.kind !== "operator").map((s) => `${s.name} (${who.get(s.name)})`).join("; ")}`,
        `Other quarters available: ${list.calls.filter((c) => c.url !== call.url).map((c) => c.quarter ?? c.date).join(", ")}`,
        q ? `${turns.length} turns mention "${q}"${section !== "all" ? ` in ${section}` : ""}:` : `${section === "all" ? "Transcript" : section === "qa" ? "Q&A" : "Prepared remarks"}:`,
      ].join("\n");
      const body = turns.map((x) => `[${x.section === "qa" ? "Q&A" : "Remarks"}] ${x.speaker} (${who.get(x.speaker)}): ${x.text}`).join("\n\n");
      return { output: clip(`${head}\n\n${body || "(no matching turns)"}`), summary: `${tr.title}${q ? ` · "${q}"` : ""}` };
    }
    case "search_calls": {
      const query = String(args.query ?? "");
      if (!searchText(query)) return { output: "Give at least one word to search for.", summary: "Empty search" };
      const asked = Array.isArray(args.tickers) ? args.tickers.map((x) => String(x).toUpperCase()).slice(0, 25) : [];
      const tickers = asked.filter((x) => coverageOf(x));
      if (asked.length && !tickers.length) return { output: `${asked.join(", ")} not in coverage; stored calls exist only for covered companies.`, summary: "Not covered" };
      const since = typeof args.since === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.since) ? args.since : undefined;
      const who = whoOf(args.speaker);
      const section = args.section === "prepared" || args.section === "qa" ? args.section : undefined;
      const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 60);
      const r = await searchEarningsCalls({ data: { q: query, ...(tickers.length ? { tickers } : {}), ...(since ? { since } : {}), who, ...(section ? { section } : {}), limit } });
      if (r.error) return { output: `Call search failed: ${r.error}`, summary: "Call search failed" };
      const scope = tickers.length ? tickers.join(", ") : "all covered companies";
      if (!r.hits.length) return { output: `No stored call turn matches "${query}" in ${scope}${since ? ` since ${since}` : ""}. Stored calls do not cover every company and quarter; try fewer words, or get_earnings_call / web_research.`, summary: `No call matches for "${query}"` };
      const lines = r.hits.map((h) => {
        const by = [h.speaker, h.speakerKind === "analyst" ? h.firm : h.role, h.speakerKind].filter(Boolean).join(", ");
        const link = `/app/companies/${h.ticker}/calls?call=${encodeURIComponent(h.url)}&turn=${h.seq}`;
        const src = h.sourceKind === "vendor" ? `transcript from ${h.sourceName} (a data vendor, not the company's own publication)` : h.sourceKind === "issuer" ? (h.kind === "remarks" ? "the company's prepared remarks" : "the company's transcript") : h.sourceName;
        return `${h.ticker} ${h.quarter ?? ""} (${h.date ?? "undated"}) · ${by} · ${h.section === "qa" ? "Q&A" : "Remarks"} · ${src}\n"${snippetText(h.snippet).replace(/\s+/g, " ").trim()}"\nOpen: ${link}`;
      });
      const head = `${r.capped ? `${r.total}+` : r.total} speaker turns match "${query}" in ${scope}${since ? ` since ${since}` : ""}${who !== "all" ? `, said by ${who}` : ""}; the ${r.hits.length} closest are below. Excerpts are verbatim but cut ("…"); cite each with its Open link as a normal link, and name a vendor transcript as the vendor's.`;
      return { output: clip(`${head}\n\n${lines.join("\n\n")}`), summary: `${r.hits.length} call matches · "${query}"` };
    }
    case "read_webpage": {
      const r = await readWebpage({ data: { url: String(args.url) } });
      if (!r.markdown) return { output: `Couldn't read ${args.url}${"error" in r && r.error ? `: ${r.error}` : ""}.`, summary: `Couldn't read page` };
      let text = r.markdown;
      const q = typeof args.query === "string" ? args.query.trim() : "";
      if (q) {
        const lower = text.toLowerCase();
        const hits: string[] = [];
        let i = lower.indexOf(q.toLowerCase());
        while (i >= 0 && hits.length < 6) {
          hits.push(text.slice(Math.max(0, i - 900), i + 1500));
          i = lower.indexOf(q.toLowerCase(), i + 1500);
        }
        if (hits.length) text = hits.join("\n…\n");
      }
      let host = String(args.url);
      try { host = new URL(host).hostname.replace(/^www\./, ""); } catch { /* keep raw */ }
      return { output: clip(`${"title" in r && r.title ? r.title : ""} — ${r.url}\n\n${text}`), summary: `Read ${host}` };
    }
    case "web_map": {
      const r = await mapSite({ data: { url: String(args.url), search: typeof args.search === "string" && args.search ? args.search : undefined, limit: 120 } });
      if (!r.links.length) return { output: `No URLs found${"error" in r && r.error ? ` (${r.error})` : ""}.`, summary: "No URLs found" };
      return { output: clip(r.links.join("\n")), summary: `${r.links.length} URLs on ${hostOf(String(args.url))}` };
    }
    case "web_crawl": {
      const inc = Array.isArray(args.include_paths) ? (args.include_paths as string[]) : undefined;
      const r = await crawlSite({ data: { url: String(args.url), limit: Math.max(1, Math.min(25, Number(args.limit) || 8)), includePaths: inc } });
      if (!r.pages.length) return { output: `Crawl ${r.status}${"error" in r && r.error ? `: ${r.error}` : ""}; no pages.`, summary: "Crawl returned nothing" };
      const per = Math.floor(MAX * 2 / r.pages.length);
      return { output: r.pages.map((p) => `## ${p.title ?? ""} — ${p.url}\n${p.markdown.slice(0, per)}`).join("\n\n").slice(0, MAX * 2), summary: `${r.pages.length} pages from ${hostOf(String(args.url))}${r.status !== "completed" ? " (partial)" : ""}` };
    }
    case "web_extract": {
      const r = await extractFromPage({ data: { url: String(args.url), prompt: String(args.prompt) } });
      if (!r.json) return { output: `Extraction failed${"error" in r && r.error ? `: ${r.error}` : ""}.`, summary: "Extraction failed" };
      return { output: clip(`Source: ${r.url}\n${r.json}`), summary: `Extracted from ${hostOf(r.url)}` };
    }
    case "fetch_url": {
      const r = await fetchUrl({ data: { url: String(args.url) } });
      if ("error" in r && r.error) return { output: `Fetch failed: ${r.error}`, summary: "Fetch failed" };
      return { output: clip(`HTTP ${r.status} ${r.contentType} — ${r.url}\n${r.body}`), summary: `HTTP ${r.status} · ${hostOf(r.url)}` };
    }
    case "scroll_to":
    case "highlight":
    case "read_section": {
      const target = String(args.target ?? "");
      const kind = (args.kind as LocateKind) ?? "auto";
      const near = typeof args.near === "string" && args.near.trim() ? args.near.trim() : undefined;
      const hit = name === "highlight" ? locateNear(target, kind, near) : locate(target, kind);
      if (!hit) throw new Error(`Nothing matching "${target}" on this page. Sections here: ${outline().slice(0, 25).join(" · ") || "none"}`);
      const region = regionOf(hit.el);
      const moved = name === "read_section" ? null : await bringIntoView(name === "highlight" ? hit.el : region);
      const note = moved ? ` (${moved})` : "";
      if (name === "scroll_to") return { output: `Scrolled to "${hit.label}" (${hit.how} match), clear of the assistant panel${note}.`, summary: hit.label };
      if (name === "highlight") {
        const label = String(args.label ?? hit.label);
        const n = nextPin();
        const pin: Pin = { n, target, kind, near, label, path: pagePath() };
        highlight(hit.how === "text" ? hit.el : region, label, 0, { n });
        addTourStop(pin);
        const dupes = hit.how === "text" && !near ? countText(target) : 0;
        const warn = dupes > 1 ? ` Note: "${target}" appears ${dupes} times on this page and the first was marked. If that is the wrong one, call highlight again with near set to the section it sits in.` : "";
        return {
          output: `Highlighted "${hit.label}" for the user as stop ${n}${note}. It stays on the page. In your answer, tie the point to it with a markdown link: [short phrase](pin:${n}).${warn}`,
          summary: label,
          pins: [pin],
        };
      }
      const text = readRegion(hit.el, 8000);
      return { output: `Section "${hit.label}":\n${text || "(no text)"}`, summary: hit.label };
    }
    case "suggest_replies": {
      const seen = new Set<string>();
      const choices = ((args.options as unknown[] | undefined) ?? [])
        .map((o) => String(o ?? "").replace(/\s+/g, " ").trim().slice(0, 60))
        .filter((o) => o && !seen.has(o.toLowerCase()) && seen.add(o.toLowerCase()))
        .slice(0, 4);
      if (choices.length < 2) throw new Error("Give 2 to 4 different options");
      return {
        output: `Shown as buttons under your answer: ${choices.join(" | ")}. Now give your short answer and end with one question. Do not list these options again in the text.`,
        summary: `${choices.length} options`,
        choices,
      };
    }
    case "guide": {
      const stops = ((args.stops as Record<string, unknown>[] | undefined) ?? []).slice(0, 8).map(
        (s): StopSpec => ({
          target: String(s.target ?? ""),
          kind: (s.kind as LocateKind) ?? "auto",
          near: typeof s.near === "string" ? s.near : undefined,
          click: typeof s.click === "string" ? s.click : undefined,
          label: String(s.label ?? s.target ?? "").slice(0, 120),
          explain: typeof s.explain === "string" ? s.explain.slice(0, 260) : undefined,
        }),
      ).filter((s) => s.target.trim());
      if (!stops.length) throw new Error("Give at least one stop with a target");
      const say = ctx.narrate;
      const r = await playStops(stops, 1100, say ? (p) => say(`${p.label}. ${p.explain ?? ""}`) : undefined, ctx.stopped);
      if (!r.pins.length) throw new Error(`None of the stops were found on this page (${r.missed.map((m) => `"${m}"`).join(", ")}). Sections here: ${outline().slice(0, 25).join(" · ") || "none"}`);
      const lines = r.pins.map((p) => `${p.n}. ${p.label}`);
      const seen = new Set<string>();
      const replies = ((args.replies as unknown[] | null | undefined) ?? [])
        .map((o) => String(o ?? "").replace(/\s+/g, " ").trim().slice(0, 60))
        .filter((o) => o && !seen.has(o.toLowerCase()) && seen.add(o.toLowerCase()))
        .slice(0, 4);
      return {
        output:
          `Walked the user through ${r.pins.length} stop${r.pins.length === 1 ? "" : "s"}, each numbered and left on the page with its explanation beside it:\n${lines.join("\n")}` +
          (r.missed.length ? `\nNot found and skipped: ${r.missed.map((m) => `"${m}"`).join(", ")}. Sections here: ${outline().slice(0, 25).join(" · ")}.` : "") +
          (r.notes.length ? `\nNotes: ${r.notes.join("; ")}.` : "") +
          (replies.length >= 2 ? `\nNext moves are shown as buttons under your answer: ${replies.join(" | ")}. Do not list them in the text.` : "") +
          `\nThe user has already seen and heard each stop. Do not repeat them. Answer in one or two sentences that add the takeaway across them, linking a stop where useful, e.g. [short phrase](pin:${r.pins[0].n}), then ask one question.`,
        summary: `${r.pins.length} stop${r.pins.length === 1 ? "" : "s"}`,
        pins: r.pins,
        choices: replies.length >= 2 ? replies : undefined,
      };
    }
    case "get_site_map": {
      const t = location.pathname.match(/\/app\/companies\/([A-Za-z0-9.-]+)/)?.[1] ?? new URLSearchParams(location.search).get("t");
      return { output: `${siteMapText(t)}\nYou are on ${location.pathname}${location.search}.`, summary: "App pages" };
    }
    case "go_to_path": {
      const path = String(args.path ?? "");
      if (!isAppPath(path)) throw new Error(`"${path}" is not a page in the app. Call get_site_map for the real paths.`);
      if (!ctx.navigate) return { output: `Navigation is only available in the side-panel assistant. Give the user this link instead: ${path}`, summary: path };
      ctx.navigate(path);
      await new Promise((res) => setTimeout(res, 500));
      return { output: `Opened ${path} for the user. Opening a page is not the answer: wait for it, call get_page_context, then point at what the user asked for with guide or highlight before you reply.`, summary: path };
    }
    case "find_on_page": {
      const q = String(args.query ?? "");
      const r = findOnPage(q, { regex: args.regex === true, limit: Number(args.limit) || 12 });
      if (!r.total) return { output: `No match for "${q}" on this page. Sections here: ${outline().slice(0, 25).join(" · ") || "none"}`, summary: "No match" };
      const lines = r.matches.map((m, i) => `${i + 1}. [${m.section || "no section"}] <${m.tag}> ${m.where ? `(${m.where}) ` : ""}${m.text}`);
      return { output: `${r.total} match${r.total === 1 ? "" : "es"} for "${q}"${r.total > r.matches.length ? `, first ${r.matches.length} shown` : ""}:\n${lines.join("\n")}\nTo point at one, use guide or highlight with the matched text as target and its section as near.`, summary: `${r.total} match${r.total === 1 ? "" : "es"}` };
    }
    case "read_table": {
      const target = String(args.target ?? "");
      const hit = locate(target, "auto");
      if (!hit) throw new Error(`Nothing matching "${target}" on this page. Sections here: ${outline().slice(0, 25).join(" · ") || "none"}`);
      const t = readTable(hit.el, Number(args.max_rows) || 40);
      if (!t) throw new Error(`"${hit.label}" has no table. Use read_section for its text.`);
      return { output: clip(`Table "${t.caption || hit.label}" (${t.rows.length} of ${t.total} rows):\n${t.rows.map((r) => r.join(" | ")).join("\n")}`), summary: `${t.total} rows` };
    }
    case "inspect_element": {
      const target = String(args.target ?? "");
      const hit = locate(target, (args.kind as LocateKind) ?? "auto");
      if (!hit) throw new Error(`Nothing matching "${target}" on this page. Sections here: ${outline().slice(0, 25).join(" · ") || "none"}`);
      return { output: inspectElement(hit.el), summary: hit.label };
    }
    case "set_layout": {
      const sidebar = args.sidebar === "collapse" || args.sidebar === "expand" ? args.sidebar : undefined;
      const panel = args.panel === "compact" || args.panel === "normal" ? args.panel : undefined;
      window.dispatchEvent(new CustomEvent("fu:layout", { detail: { sidebar, panel } }));
      await new Promise((res) => setTimeout(res, 320));
      const did = [sidebar && `sidebar ${sidebar === "collapse" ? "collapsed" : "expanded"}`, panel && `assistant panel ${panel === "compact" ? "narrowed" : "back to normal"}`].filter(Boolean);
      return { output: did.length ? `Done: ${did.join(", ")}. Both go back to how the user had them when you finish answering.` : "Nothing changed.", summary: did.join(", ") || "no change" };
    }
    case "click": {
      const target = String(args.target ?? "");
      const hit = locate(target, "auto");
      if (!hit) throw new Error(`No control labelled "${target}" on this page`);
      const r = safeClick(hit.el);
      if (!r.ok) throw new Error(`Not pressed: ${r.reason}`);
      await new Promise((res) => setTimeout(res, 350));
      return { output: `Pressed "${r.label || hit.label}". Call read_section or get_page_context to see the result.`, summary: r.label || hit.label };
    }
    case "show_canvas": {
      const tab = (args.tab as "views" | "browser" | "files") ?? "views";
      if (args.open === false) canvas.hide();
      else canvas.show(tab);
      return { output: args.open === false ? "Canvas closed." : `Canvas open on ${tab}.`, summary: args.open === false ? "closed" : tab };
    }
    case "render_view": {
      let raw: unknown = args.spec;
      canvas.setBuilding(viewLabel(raw).title || "Building view");
      if (typeof raw === "string") {
        try {
          raw = JSON.parse(raw);
        } catch (e) {
          canvas.setBuilding(null);
          throw new Error(`spec is not valid JSON: ${(e as Error).message}. Send the spec as one JSON object string.`);
        }
      }
      // One automatic repair pass (numeric strings, missing x/series, type aliases); else a short fix hint.
      const r = parseOrRepair(raw);
      if (!r.ok) canvas.setBuilding(null);
      if (!r.ok) throw new Error(`View rejected: ${r.error}.${r.hint ? ` Fix: ${r.hint}` : ""}`);
      if (r.spec.type === "file" && !canvas.file(r.spec.fileId)) canvas.setBuilding(null);
      if (r.spec.type === "file" && !canvas.file(r.spec.fileId)) throw new Error(`No file with id ${r.spec.fileId}; create_file returns the id`);
      const v = canvas.addView(r.spec);
      canvas.setBuilding(null);
      // Self-check: wait for the canvas to draw it, then look for problems a reader would notice.
      const drawn = await canvas.waitRender(v.id, JSON.stringify(r.spec).includes('"mermaid"') ? 4000 : 1200);
      const problems = [...(drawn && !drawn.ok ? [`render failed: ${drawn.error}`] : []), ...checkView(r.spec)];
      if (drawn && !drawn.ok) canvas.removeView(v.id);
      const notes = [
        r.repaired?.length ? `Auto-fixed: ${r.repaired.join("; ")}.` : "",
        problems.length ? `Self-check found: ${problems.join("; ")}. ${drawn && !drawn.ok ? "The view was removed; send a corrected spec." : "Consider re-rendering a corrected view."}` : "Self-check passed.",
      ].filter(Boolean);
      return { output: `${drawn && !drawn.ok ? "View failed to render" : `Rendered ${r.spec.type} view "${r.spec.title ?? r.spec.type}" (${v.id}) in the canvas`}. ${notes.join(" ")}`, summary: r.spec.title ?? r.spec.type };
    }
    case "create_file": {
      const built = await buildFile({
        format: String(args.format) as FileFormat,
        name: String(args.name ?? "file"),
        columns: (args.columns as string[] | null) ?? null,
        rows: (args.rows as Cell[][] | null) ?? null,
        content: (args.content as string | null) ?? null,
      });
      const f = canvas.addFile({ name: built.name, mime: built.mime, size: built.size, url: URL.createObjectURL(built.blob), source: "assistant", preview: built.preview });
      canvas.show("files");
      return {
        output: `Created ${f.name} (${fmtBytes(f.size)}), file id ${f.id}. The user can download it from the canvas; render_view {"type":"file","fileId":"${f.id}"} shows it in a dashboard.`,
        summary: `${f.name} · ${fmtBytes(f.size)}`,
      };
    }
    case "browser_task": {
      const tasks = ((args.tasks as { goal: string; start_url: string | null; screenshot?: boolean; output_schema?: string | null }[]) ?? []).slice(0, 4);
      if (!tasks.length) throw new Error("Give at least one task");
      const r = await browserStart({
        data: { tasks: tasks.map((t) => ({ goal: t.goal, start_url: t.start_url || null, screenshot: !!t.screenshot, output_schema: t.output_schema || null })), mode: args.mode === "thorough" ? "thorough" : "fast" },
      });
      const ok = r.runs.filter((x) => x.id);
      const failed = r.runs.filter((x) => !x.id);
      if (!ok.length) throw new Error(failed[0]?.error ?? "Browser Use did not start");
      canvas.upsertRuns(ok.map((x) => ({ id: x.id, token: x.token, goal: x.goal, status: x.status, done: false, startedAt: Date.now() })));
      return {
        output: `Started ${ok.length} browser task(s): ${ok.map((x) => `${x.id} (${x.goal.slice(0, 60)})`).join("; ")}${failed.length ? `. Failed to start: ${failed.map((f) => f.error).join("; ")}` : ""}. Poll browser_status with these ids.`,
        summary: `${ok.length} browser${ok.length === 1 ? "" : "s"} live`,
      };
    }
    case "browser_status": {
      const ids = ((args.task_ids as string[]) ?? []).slice(0, 6);
      const handles = ids.map((id) => canvas.run(id)).filter((r): r is NonNullable<typeof r> => !!r && !!r.token);
      if (!handles.length) throw new Error("Unknown task ids; use the ids browser_task returned");
      const sig = (r: { status: string; steps?: unknown[] }) => `${r.status}:${r.steps?.length ?? 0}`;
      const before = new Map(handles.map((h) => [h.id, sig(h)]));
      const deadline = Date.now() + 25_000;
      let runs: BrowserRunInfo[] = [];
      for (;;) {
        runs = (await browserStatus({ data: { runs: handles.map((h) => ({ id: h.id, token: h.token })) } })).runs as BrowserRunInfo[];
        canvas.upsertRuns(runs);
        const changed = runs.some((r) => r.done || before.get(r.id) !== sig(r));
        if (changed || Date.now() > deadline) break;
        await new Promise((res) => setTimeout(res, 4000));
      }
      const lines = runs.map((r) => {
        const last = (r.steps ?? []).slice(-4).map((s) => `  · ${s.tool}: ${s.input.replace(/\s+/g, " ").slice(0, 120)}${s.output ? ` → ${s.output.replace(/\s+/g, " ").slice(0, 160)}` : ""}`);
        return [
          `${r.id}: ${r.status}${r.done ? " (done)" : ""}${r.currentUrl ? ` · at ${r.currentUrl}` : ""}${r.pageTitle ? ` (${r.pageTitle})` : ""}`,
          ...last,
          r.texts?.length ? `  text: ${r.texts[r.texts.length - 1].slice(0, 1500)}` : "",
          r.result ? `  RESULT: ${r.result.slice(0, 4000)}` : "",
          r.error ? `  ERROR: ${r.error}` : "",
        ]
          .filter(Boolean)
          .join("\n");
      });
      const done = runs.filter((r) => r.done).length;
      return { output: clip(lines.join("\n\n")), summary: `${done}/${runs.length} done` };
    }
    case "browser_files": {
      const h = canvas.run(String(args.task_id ?? ""));
      if (!h?.token) throw new Error("Unknown task id");
      const { files } = await browserFiles({ data: { id: h.id, token: h.token } });
      const added: string[] = [];
      const inline: string[] = [];
      for (const f of files) {
        if (!f.url && !f.data) continue;
        const mime = mimeOf(f.name);
        let preview: string | undefined;
        let url = f.url ?? "";
        // Small files arrive inline (presigned URLs expire within a minute); keep a local copy.
        if (f.data) {
          const bin = atob(f.data);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          url = URL.createObjectURL(new Blob([bytes], { type: mime }));
          if (mime.startsWith("text/") || mime === "application/json") {
            preview = new TextDecoder().decode(bytes.subarray(0, 16000)).slice(0, 4000);
            inline.push(`--- ${f.name} ---\n${preview}`);
          }
        }
        const cf = canvas.addFile({ name: f.name, mime, size: f.size, url, source: "browser", preview });
        added.push(`${cf.name} (${fmtBytes(cf.size)}, id ${cf.id})`);
        if (mime.startsWith("image/")) canvas.addView({ type: "file", title: f.name, fileId: cf.id });
      }
      if (added.length) canvas.show("files");
      return {
        output: added.length ? `Added ${added.length} file(s) to the canvas: ${added.join("; ")}${inline.length ? `\n\n${clip(inline.join("\n\n"))}` : ""}` : "No files saved by this task yet.",
        summary: `${added.length} file${added.length === 1 ? "" : "s"}`,
      };
    }
    case "browser_import_file": {
      const f = canvas.get().files.find((x) => x.id === String(args.file_id ?? ""));
      if (!f) throw new Error("Unknown file id; collect it with browser_files first");
      const ext = (f.name.split(".").pop() ?? "").toLowerCase();
      if (!["docx", "xlsx", "pptx", "pdf"].includes(ext)) throw new Error(`Office Studio opens .docx, .xlsx, .pptx and .pdf files, not .${ext}`);
      const blob = await (await fetch(f.url)).blob();
      const { supabase } = await import("@/integrations/supabase/client");
      const { ulid } = await import("ulid");
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Sign in again to save files");
      const id = ulid();
      const up = await supabase.storage.from("office-files").upload(`${u.user.id}/${id}.${ext}`, blob, { contentType: f.mime });
      if (up.error) throw new Error(up.error.message);
      const { importOfficeFile } = await import("@/lib/office/files.functions");
      await importOfficeFile({ data: { id, kind: ext as "docx" | "xlsx" | "pptx" | "pdf", title: String(args.title || f.name).slice(0, 200), size: blob.size } });
      return { output: `Saved ${f.name} to Office Studio as Office file ${id} (${ext}).`, summary: f.name };
    }
    case "browser_stop": {
      const h = canvas.run(String(args.task_id ?? ""));
      if (!h?.token) throw new Error("Unknown task id");
      await browserStop({ data: { id: h.id, token: h.token } });
      canvas.upsertRuns([{ id: h.id, status: "cancelled", done: true }]);
      return { output: `Stopped ${h.id}.`, summary: "stopped" };
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

interface BrowserRunInfo {
  id: string;
  token: string;
  status: string;
  done: boolean;
  task?: string;
  liveUrl?: string | null;
  currentUrl?: string | null;
  pageTitle?: string | null;
  result?: string | null;
  error?: string | null;
  steps?: { id: number; tool: string; input: string; output: string; status: string }[];
  texts?: string[];
  costUsd?: string | null;
}

function mimeOf(name: string) {
  if (/\.png$/i.test(name)) return "image/png";
  if (/\.jpe?g$/i.test(name)) return "image/jpeg";
  if (/\.webp$/i.test(name)) return "image/webp";
  if (/\.pdf$/i.test(name)) return "application/pdf";
  if (/\.csv$/i.test(name)) return "text/csv";
  if (/\.json$/i.test(name)) return "application/json";
  if (/\.(md|txt)$/i.test(name)) return "text/plain";
  if (/\.xlsx$/i.test(name)) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return "application/octet-stream";
}

