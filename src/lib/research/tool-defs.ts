// Function-tool definitions shared by the research agent server step and the
// browser executor. Pure data — safe to import anywhere.
import { OFFICIAL_SOURCE_TOOL_DEFS } from "@/lib/sources/research-tools";

const obj = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: "string", description, ...extra });
const nullable = (schema: Record<string, unknown>) => ({ ...schema, type: [schema.type as string, "null"] });

export const TOOL_DEFS = [
  ...OFFICIAL_SOURCE_TOOL_DEFS,
  {
    type: "function", name: "get_industry_workup",
    description: "Dated industry and sector evidence for a covered ticker, exact group name or slug. Includes cap- and equal-weighted returns, excess return vs SPY, operating trends with sample counts, concentration and industry-specific questions to test.",
    parameters: obj({ target: str("Covered ticker or exact sector/industry name or slug") }, ["target"]), strict: true,
  },
  {
    type: "function",
    name: "get_coverage",
    description: "List the companies with full SEC datasets, with TTM revenue, net income, FCF, margins, growth and latest filing.",
    parameters: obj({}, []),
    strict: true,
  },
  {
    type: "function",
    name: "get_financials",
    description:
      "Reported financial statement table, as the Financials tab shows it: the scheduled build's statements from XBRL company facts plus any newer 10-Q/10-K the build has not added yet, read from the filing's inline XBRL at view time (up to four filings, newest first, within the page's download budget; a filing the page already read is not read again). Columns read at view time are marked with the form and accession they came from. Every value carries the SEC accession number it came from; * marks a calculated value (quarterly fourth quarters are the year less nine months). The Statement currency line, in the page's words, says which period the statements run through, which columns were read at view time, and which newer filings could not be read (then the table is the scheduled build only for those periods). An earnings release (8-K) newer than the last 10-Q/10-K is reported results not yet in the statements.",
    parameters: obj(
      {
        ticker: str("Ticker, e.g. NVDA"),
        statement: { type: "string", enum: ["income", "balance", "cashflow", "kpis"] },
        frequency: { type: "string", enum: ["annual", "quarterly"] },
        periods: { type: "integer", description: "Number of most recent periods, 1-16" },
        metrics: nullable({ type: "array", items: { type: "string" }, description: "Optional metric keys to include, e.g. revenue, grossMargin. null for all rows." }),
      },
      ["ticker", "statement", "frequency", "periods", "metrics"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_segments",
    description: "Segment, product and geographic revenue (and segment operating income) from inline-XBRL dimensional facts in recent 10-K/10-Q filings.",
    parameters: obj({ ticker: str("Ticker"), frequency: { type: "string", enum: ["annual", "quarterly"] } }, ["ticker", "frequency"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_filing_detail",
    description:
      "The dimensional detail of a company's 10-K or 10-Q, grouped like an analyst reads it: revenue by segment, product, channel and geography (countries and US states); the segment P&L with each segment's significant expenses (ASC 280); for banks and lenders the loan book by portfolio, class, industry and region with allowance, charge-offs, provision, nonaccrual and 90+ days past due, deposits by type, and regulatory capital and ratios; customer, supplier and regional concentration percentages; purchase obligations and backlog by year due; inventory components; property by asset type; operating counts (stores, aircraft, properties). The annual view spans about seven fiscal years (the latest 10-K plus the 10-Ks two and four years back; each column comes from the newest filing reporting it, and the header says which filing to cite for which years). Every table carries the filing citation. With ticker null and section 'concentration': the covered companies most dependent on one customer, and who names whom. Prefer this over get_segments for anything beyond revenue by segment.",
    parameters: obj(
      {
        ticker: nullable(str("Covered ticker, or null for the cross-company concentration ranking")),
        section: nullable({ type: "string", enum: ["revenue", "segments", "insurance", "lending", "capital", "concentration", "geography", "costs", "commitments", "inventory", "other"], description: "One section ('insurance' = premiums written/earned, losses and benefits, prior-year reserve development, acquisition costs and underwriting income by segment or product line; 'lending' = loans, credit losses and deposits; 'capital' = regulatory capital), or null for all" }),
        filing: nullable({ type: "string", enum: ["annual", "quarterly"], description: "Latest 10-K (default) or the latest 10-Q filed after it" }),
      },
      ["ticker", "section", "filing"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_exposures",
    description:
      "Cross-company comparisons from every covered company's latest 10-K tags. view 'region': which companies earn the most from one country or region (e.g. China, Taiwan, Europe, United States), with revenue there, its share of revenue, the change in share vs about three years earlier, and the filing citation; companies name their own regions, so each line shows the name as filed. view 'lenders': every bank and lender's loans, loan growth, deposits, loans/deposits, net charge-off rate, allowance and nonaccrual ratios, sortable. view 'deposits': which covered banks hold one US state's deposits (FDIC Summary of Deposits, June 30 branch survey): deposits there, branches, share of the state's deposits, share of the bank's deposits and 1-year change (region = two-letter state code). view 'insurers': every insurer's net premiums earned and growth, premiums written, loss & benefit ratio, prior-year reserve development (+ = adverse), acquisition-cost ratio, underwriting income and reserves ÷ premiums (sort: premiums, growth, loss_ratio, reserve_development). view 'company': one company's region shares (with its rank among peers breaking out the same region), loan book or insurance figures, and for banks its deposits by state and metro. Use for 'who is most exposed to X', tariff/geopolitical screens and bank credit comparisons; then get_filing_detail for one company's full tables.",
    parameters: obj(
      {
        view: { type: "string", enum: ["region", "lenders", "insurers", "deposits", "company"] },
        region: nullable(str("Region or country for view 'region' (name, ISO code or key such as china, taiwan, europe, apac, us); two-letter US state code for view 'deposits'")),
        ticker: nullable(str("Ticker for view 'company'")),
        sort: nullable({ type: "string", enum: ["loans", "nco", "allowance", "nonaccrual", "growth", "premiums", "loss_ratio", "reserve_development"], description: "Lenders: loans, nco, allowance, nonaccrual, growth (default loans). Insurers: premiums, growth, loss_ratio, reserve_development (default premiums)." }),
        limit: nullable({ type: "number", description: "Rows to return (default 40)" }),
      },
      ["view", "region", "ticker", "sort", "limit"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_options",
    description:
      "Options-market context from one stored snapshot per stock and trading day (Yahoo Finance option quotes since 27 Nov 2026, with implied volatility and delta computed from the quoted prices; Cboe delayed quotes before that; each answer names its source and quote time). With a ticker: 30-day implied volatility (with IV rank/percentile once 20+ days are recorded), 20-day realized volatility and implied ÷ realized, 25-delta skew, put/call open interest and volume, the move priced to each upcoming expiry (at-the-money straddle ÷ price), and for the next earnings report the priced move against the stock's past report reactions (how many past reports moved more). Without a ticker: every stock ranked by sort (iv, iv_rank, iv_change, put_call, volume = option volume vs its 20-day average, skew, earnings = biggest priced report moves). Use for 'what does the market expect for earnings', vol/positioning screens and to size a setup's expected move; it is market pricing, not a forecast.",
    parameters: obj(
      {
        ticker: nullable(str("Ticker for one company; null for the cross-stock ranking")),
        sort: nullable({ type: "string", enum: ["iv", "iv_rank", "iv_change", "put_call", "volume", "skew", "earnings"], description: "Ranking for the cross-stock view (default iv)" }),
        limit: nullable({ type: "number", description: "Rows for the ranking (default 30)" }),
      },
      ["ticker", "sort", "limit"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "list_filings",
    description: "Recent SEC filings for a company with accession numbers, form types, periods and filing dates.",
    parameters: obj(
      {
        ticker: str("Ticker"),
        forms: nullable({ type: "array", items: { type: "string" }, description: "Form types to include, e.g. ['10-K','10-Q','8-K']. null for all." }),
        limit: { type: "integer", description: "Max rows, 1-40" },
      },
      ["ticker", "forms", "limit"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "read_filing",
    description:
      "Read passages from an SEC filing document. Give a search phrase to return the passages around each match (e.g. 'risk factors', 'Data Center', 'gross margin'). Returns plain text.",
    parameters: obj(
      {
        ticker: str("Ticker of the filer"),
        accession: str("Accession number, e.g. 0001045810-26-000123"),
        document: nullable(str("Specific document file name (e.g. an exhibit). null for the primary document.")),
        query: str("Phrase to search for inside the document"),
      },
      ["ticker", "accession", "document", "query"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "search_filings",
    description: "EDGAR full-text search across all SEC filings since 2001. Optionally restrict to one covered company.",
    parameters: obj({ query: str("Search phrase; quote exact phrases"), ticker: nullable(str("Optional covered ticker")) }, ["query", "ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_price_history",
    description: "Daily price history summary for a ticker or ETF/index (e.g. SPY, ^VIX): returns, volatility, drawdown, moving averages and a monthly close series.",
    parameters: obj({ symbol: str("Symbol"), range: { type: "string", enum: ["6mo", "1y", "2y", "5y"] } }, ["symbol", "range"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_quotes",
    description: "Latest quotes (price, day change) for up to 10 symbols.",
    parameters: obj({ symbols: { type: "array", items: { type: "string" } } }, ["symbols"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_insider_trades",
    description: "Form 4 insider transactions for a covered company (open-market purchases/sales, grants, tax withholding).",
    parameters: obj({ ticker: str("Ticker"), open_market_only: { type: "boolean" }, limit: { type: "integer" } }, ["ticker", "open_market_only", "limit"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_macro",
    description:
      "FRED economic series. Known ids include FEDFUNDS, DGS2, DGS10, T10Y2Y, T10Y3M, CPIAUCSL, CPILFESL, PCEPILFE, T5YIE, UNRATE, PAYEMS, ICSA, JTSJOL, A191RL1Q225SBEA, INDPRO, RSAFS, UMCSENT, M2SL, WALCL, BAMLH0A0HYM2, VIXCLS, NFCI, DTWEXBGS, HOUST, MORTGAGE30US.",
    parameters: obj({ series_id: str("FRED series id"), years: { type: "integer", description: "Years of history, 1-30" } }, ["series_id", "years"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_news",
    description: "Recent news headlines (Yahoo Finance) for a ticker or topic.",
    parameters: obj({ query: str("Ticker or topic") }, ["query"]),
    strict: true,
  },
  {
    type: "function",
    name: "web_research",
    description:
      "Search the web (Tavily) for recent news, earnings call coverage, transcripts, investor-relations pages, analyst commentary and industry data. Returns titles, URLs, dates and content snippets. Prefer this over hosted web search for finance topics.",
    parameters: obj(
      {
        query: str("Search query, e.g. 'NVIDIA Q3 FY2027 earnings call gross margin guidance'"),
        topic: { type: "string", enum: ["general", "news", "finance"] },
        days: nullable({ type: "integer", description: "Only results from the last N days (news topic). null for any time." }),
      },
      ["query", "topic", "days"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_earnings_call",
    description:
      "Earnings-call transcript for a covered company, parsed into speaker turns (management, analysts with firms). Pick a quarter (e.g. 'Q3 2026') or null for the latest; give a search phrase to get only the turns that mention it, or a section. Lists the other available quarters.",
    parameters: obj(
      {
        ticker: str("Covered ticker"),
        quarter: nullable(str("Fiscal quarter as named on the call, e.g. 'Q4 2026'; null for the latest")),
        query: nullable(str("Phrase to search for, e.g. 'gross margin' or 'tariff'")),
        section: { type: "string", enum: ["all", "prepared", "qa"] },
      },
      ["ticker", "quarter", "query", "section"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "search_calls",
    description:
      "Full-text search across every stored earnings call (about 8,200 calls of 1,700 companies; company transcripts and prepared remarks back to 2004 where stored, a data vendor's transcripts for the last year). Returns the matching speaker turns word for word with company, quarter, date, speaker, role or firm, and an in-app link that opens the call at that turn. Use for 'who talked about X', a theme across companies or a sector, or what one company said about a topic over many years; then get_earnings_call to read around a hit. Words are matched by stem; put an exact phrase in double quotes; 'or' and a leading minus work as in web search.",
    parameters: obj(
      {
        query: str("Words or a quoted phrase, e.g. 'tariff pricing' or '\"data center\" demand'"),
        tickers: nullable({ type: "array", items: { type: "string" }, description: "Covered tickers to search in (at most 25); null for every company" }),
        since: nullable(str("Only calls held on or after this date, YYYY-MM-DD; null for any date")),
        speaker: { type: "string", enum: ["all", "management", "analyst"], description: "Who said it" },
        section: { type: "string", enum: ["all", "prepared", "qa"] },
        limit: nullable({ type: "integer", description: "How many turns to return, 1 to 60; null for 20" }),
      },
      ["query", "tickers", "since", "speaker", "section", "limit"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "read_webpage",
    description:
      "Read the full text of a web page (Firecrawl) as markdown: earnings call transcripts, IR press releases, investor presentations, articles. Give an optional search phrase to return only the passages around it.",
    parameters: obj({ url: str("Full https URL"), query: nullable(str("Optional phrase to focus on")) }, ["url", "query"]),
    strict: true,
  },
  {
    type: "function",
    name: "screen_companies",
    description:
      "Screen all covered companies on TTM fundamentals. Metrics: revenue, grossProfit, operatingIncome, ebitda, netIncome, fcf, cfo, capex, sbc, rnd, buybacks, dividends, epsDiluted, cash, totalDebt, netDebt, equity, grossMargin, operatingMargin, netMargin, fcfMargin, revenueGrowthYoY, revenueCagr3y, revenueCagr5y, epsGrowthYoY, rndIntensity, capexIntensity. Ratios are fractions (0.25 = 25%).",
    parameters: obj(
      {
        filters: { type: "array", items: obj({ metric: str("Metric key"), op: { type: "string", enum: [">", ">=", "<", "<=", "="] }, value: { type: "number" } }, ["metric", "op", "value"]) },
        sector: nullable(str("Optional sector name filter (substring)")),
        sort_by: str("Metric to sort by"),
        descending: { type: "boolean" },
        limit: { type: "integer", description: "1-100" },
        columns: { type: "array", items: { type: "string" }, description: "Metric keys to show" },
      },
      ["filters", "sector", "sort_by", "descending", "limit", "columns"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "run_code",
    description:
      "Code interpreter: run JavaScript (async function body; use `return` for the result and console.log for output) in an isolated sandbox with no network. `data.universe` is every covered company's TTM fundamentals (same keys as screen_companies, plus ticker, name, sector). `data.companies[TICKER]` holds {income, balance, cashflow, kpis} each as {annual|quarterly: {periods: string[], rows: {metricKey: number[]}}} for the tickers you request. `data.prices[SYMBOL]` is [[date, close], ...] daily for requested symbols (2y). `stats` has mean, median, sum, stdev, cagr(a,b,years), corr(a,b). Use for regressions, DCFs, scenario math, custom screens, aggregations. Return {view: <render_view spec object>} or {views: [...]} to draw computed charts/tables straight into the canvas. 8s limit.",
    parameters: obj(
      {
        code: str("JavaScript function body"),
        tickers: { type: "array", items: { type: "string" }, description: "Covered tickers whose statements to load into data.companies (max 12)" },
        price_symbols: { type: "array", items: { type: "string" }, description: "Symbols whose 2y daily closes to load into data.prices (max 8)" },
        show_in_canvas: { type: "boolean", description: "Also show the code and its output as a view in the canvas (for models and analyses the user should see)" },
        title: str("Short title for the canvas view (empty string if not shown)"),
      },
      ["code", "tickers", "price_symbols", "show_in_canvas", "title"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_alt_data",
    description: "Public alternative data for a covered company (or the newest records across all companies when ticker is null): ownership (13D/13G holders), events (8-K items: deals, M&A, debt, restructuring, impairments, exec changes, restatements, cyber), contracts (USAspending federal obligations by FY + largest awards), regulatory (Federal Register), fda (approvals, recalls), recalls (NHTSA), complaints (CFPB per year), bank (FDIC call-report quarterlies), attention (monthly Wikipedia pageviews), medicare (CMS gross Medicare Part D/Part B spending on the company's drugs per year and latest quarter, plus its largest drugs; before rebates; meta.ytd marks partial years), settlement (SEC fails-to-deliver: average daily fails balance in USD per half-month, with peak day), medicare_states (CMS Part D gross drug costs of the company's own brands by prescriber state, ~5 years: share, slice of each state's Part D spending, over/under-index vs Medicare overall, top drugs per state; with ticker=null pass the two-letter state in since, e.g. since='TX', to rank every drug maker in that state), tri (EPA Toxics Release Inventory: the company's US plants by state with releases, chemicals and a production index = median of plants' reported production ratio this year ÷ last year, 6 years). With ticker=null and a series dataset (settlement, attention, complaints, bank, contracts, regulatory, medicare, tri) it returns the cross-company leaderboard: latest reading, vs a year earlier and vs the company's own trailing-year median (spikes). Every row has a source URL; cite it.",
    parameters: obj({ ticker: nullable(str("Covered ticker")), dataset: nullable({ type: "string", enum: ["ownership", "events", "capital", "contracts", "regulatory", "fda", "trials", "recalls", "consumer", "complaints", "bank", "attention", "medicare", "medicare_states", "tri", "settlement"] }), since: nullable(str("Earliest date YYYY-MM-DD (for medicare_states with ticker=null: a two-letter state code)")) }, ["ticker", "dataset", "since"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_plant_hazards",
    description: "Live operational hazards at covered companies' US plants (EPA Toxics Release Inventory plant list with coordinates and counties): active National Weather Service warnings (hurricane, tropical storm, storm surge, tornado, severe storm, flood, winter storm, ice, extreme cold/heat, high wind, red flag/fire, tsunami) and USGS M4.5+ earthquakes in the past week within a magnitude-scaled distance. Storm-drawn warnings count a plant only inside the storm outline; area warnings only when they list the plant's own NWS forecast/county/fire zone. With a ticker: that company's affected plants and their warnings; without: every affected company, most severe first. A warning is not a reported outage; say so. Cite forecast.weather.gov / USGS links.",
    parameters: obj({ ticker: nullable(str("Covered ticker; null for every affected company")) }, ["ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_hedge_fund_data",
    description: "OFR Hedge Fund Monitor (SEC Form PF leverage/borrowing/liquidity/stress tests, CFTC futures positioning by trader type incl. leveraged-fund net positions in S&P, Nasdaq, VIX, Treasuries, FX, crypto; Fed SCOOS dealer survey; FICC sponsored repo). query='overview' returns the crowding composite, key leverage gauges and the most unusual readings; otherwise words to search series names/ids (e.g. 'leveraged net S&P', 'multi strategy leverage'). Returns z-score vs history, percentile, highs/lows, last 8 points and source URL.",
    parameters: obj({ query: str("'overview' or search words") }, ["query"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_treasury_auctions",
    description: "Recent U.S. Treasury note/bond/TIPS/FRN auctions with stop-out yield, bid-to-cover, indirect (foreign) and dealer take-up, each graded strong/average/weak vs the prior six same-tenor auctions.",
    parameters: obj({ term: nullable(str("Tenor like '10-Year', '30-Year', '2-Year'; null for all")) }, ["term"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_promises",
    description: "Management promise tracker for a covered company: forward-looking commitments from its last five earnings calls (verbatim quotes), each graded kept/partial/missed/pending against later calls with the outcome quote, plus a credibility score. Slow on first use (~1 min).",
    parameters: obj({ ticker: str("Covered ticker") }, ["ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_filing_changes",
    description: "Redline of a covered company's latest 10-K vs the prior 10-K (or latest 10-Q vs the same quarter a year earlier): new/removed risk factors and paragraphs, rewritten language in MD&A, legal, controls and notes, ranked by a rule-based materiality score, with the verbatim new and old text and the heading each sits under. Cite as filing:TICKER:ACCESSION with a verbatim phrase.",
    parameters: obj({ ticker: str("Covered ticker"), form: { type: "string", enum: ["10-K", "10-Q"], description: "Annual or quarterly report" } }, ["ticker", "form"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_estimates",
    description: "Sell-side consensus for a covered company: EPS and revenue estimates (avg/low/high, analyst count, growth) for current/next quarter and fiscal year, 7/30/60/90-day EPS revisions, earnings surprise history, rating counts, price targets and recent upgrades/downgrades. Third-party data, not from filings.",
    parameters: obj({ ticker: str("Covered ticker") }, ["ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_alerts",
    description: "The user's watchlist alerts from the last 30 days: material SEC filings, open-market insider trades, new supply-chain links, alt-data events and rule-based setups, newest first.",
    parameters: obj({ ticker: nullable(str("Limit to one ticker; null for all")) }, ["ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "search_documents",
    description: "Full-text search inside stored IR documents (releases, supplements, transcripts and prepared remarks since 2023, plus their parsed tables) across one, several or all covered companies. Supports quoted phrases, OR and -exclusions. Returns ranked snippets with ticker, document id, type, fiscal label, page and source URL; follow up with read_ir_document for context. Use for questions like 'which companies mentioned tariffs in Q3 calls' or 'where does X report backlog'.",
    parameters: obj(
      {
        query: str("Search words or a quoted phrase"),
        tickers: nullable({ type: "array", items: { type: "string" }, description: "Covered tickers; null for all companies" }),
        doc_types: nullable({ type: "array", items: { type: "string", enum: ["release", "supplement", "presentation", "transcript", "remarks", "other"] } }),
        since: nullable(str("Earliest publish date YYYY-MM-DD")),
      },
      ["query", "tickers", "doc_types", "since"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "list_ir_documents",
    description: "The FiledUnder IR document store for a covered company (releases, presentations, financial supplements, transcripts, prepared remarks, annual reports collected from 8-K exhibits and the IR website, about 90 per company). Returns id, type, fiscal label, period end, publish date, pages and source URL, newest first. Use before read_ir_document.",
    parameters: obj(
      {
        ticker: str("Covered ticker"),
        doc_type: nullable({ type: "string", enum: ["release", "presentation", "supplement", "transcript", "remarks", "annual_report", "other"] }),
        query: nullable(str("Words to match in the title or fiscal label, e.g. 'Q3 FY26' or 'investor day'")),
      },
      ["ticker", "doc_type", "query"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "read_ir_document",
    description: "Text of one stored IR document by id from list_ir_documents, page by page. With query, returns only passages around each match (with page numbers); without, the first pages. Cite as the document's source URL with the page number.",
    parameters: obj({ ticker: str("Covered ticker"), doc_id: str("16-character id from list_ir_documents"), query: nullable(str("Phrase to find")) }, ["ticker", "doc_id", "query"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_company_dossier",
    description: "One call that joins everything known about a covered company over the last 12 months: filings, open-market insider trades, Form 144 proposed sales, SEC comment letters, alt-data events (13D/G, 8-K items, contracts, FDA, recalls, regulatory), verbatim-verified supply-chain intel, supply links and rule-based trade ideas. Use first for 'what's going on with X' questions, then drill in.",
    parameters: obj({ ticker: str("Covered ticker") }, ["ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_kpis",
    description: "Operating KPIs read from the company's own earnings releases, financial supplements, decks and workbooks (thousands of line items per company: segment revenue, NIM, CET1, charge-offs, deposits, backlog, users, units, margins, monthly operating metrics), each value with its document, page and printed text. Covers the pipeline's KPI corpus and this site's own deep reads, whichever is fuller. Far deeper than XBRL. Call with query null first to see the categories, then with a query for the values. Prefer this over get_financials for anything a company reports outside the three statements. Values are as extracted: the IR data tab cross-checks consolidated figures the SEC statements also carry (revenue, operating income, net income, diluted EPS; for banks net interest income and the credit-loss provision) against the 10-Q/10-K when it opens and marks those that differ or fail a check, but that check is not a guarantee (it can miss sign errors, restatements and derived fourth quarters), so for a figure that matters and is also in the statements, compare it with get_financials. Cite each value as a markdown link to the <…> link or document URL it comes with.",
    parameters: obj(
      {
        ticker: str("Covered ticker"),
        query: nullable(str("KPI words, e.g. 'net interest margin', 'card net charge-off rate', 'AWS operating income'; null for the category map")),
        frequency: nullable({ type: "string", enum: ["quarterly", "annual", "monthly"] }),
        periods: nullable({ type: "number", description: "Periods per KPI, newest first (default 5, max 20)" }),
        max_items: nullable({ type: "number", description: "KPIs to return (default 8, max 20)" }),
      },
      ["ticker", "query", "frequency", "periods", "max_items"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_setups",
    description: "The short-term setups engine (refreshed nightly over every covered stock), as the Setups page shows it: the day's verdict (how many of the rules tried clear the bar against luck; today none may), the short list (signals from listed rules only), the Watch list rows (signals of the rules nearest the bar, not listed, with no stop or target) and the rule scoreboard: each published rule's monthly record since 2022 after costs, its t against the bar luck sets for that many rules, its live record and which strict checks it fails. With a ticker: every live signal on that stock and its rule's standing. Use for trade-idea, 'is anything setting up on X' or 'do any of these rules work' questions. Signals from rules that are not listed are a watch list, not evidence; say so, give no stop or target for them, never quote a backtest average without saying it cannot be told apart from luck, and never describe a rule as proven, tested and working or predictive unless the output lists it as proven.",
    parameters: obj(
      {
        ticker: nullable(str("Only setups on this ticker; null for all")),
        family: nullable({ type: "string", enum: ["reversal", "momentum", "events", "links", "multi", "pairs"], description: "Strategy family: reversal = snap-back, links = supply chain, multi = confluence" }),
        include_watch: nullable({ type: "boolean", description: "Include the watch list (the closest rules' signals, none listed) when no rule is listed (default true)" }),
        max: nullable({ type: "number", description: "Setups to list (default 15, max 40)" }),
      },
      ["ticker", "family", "include_watch", "max"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_autopilots",
    description: "The paper-trading autopilots the user can see (house bots and their own): rules, status, return vs SPY, closed trades, hit rate, average trade, max drawdown, Sharpe, open positions and the last run. Use when the user asks how the bots or paper strategies are doing.",
    parameters: obj({}, []),
    strict: true,
  },
  {
    type: "function",
    name: "get_kpi_signals",
    description: "Statistically unusual KPI moves the pipeline detected (a move several times that KPI's usual quarterly change, trend breaks, divergences), with the fact text and the source page and quote for each. With a ticker: that company's signals and checked insights. With ticker null: the companies with the strongest signals right now, optionally by sector or signal kind. Use for 'what changed', 'what's unusual', idea generation and screening on operating data.",
    parameters: obj(
      {
        ticker: nullable(str("Covered ticker, or null for the cross-company ranking")),
        sector: nullable(str("Sector name to filter the ranking, e.g. 'Financials'")),
        kind: nullable(str("Signal kind to filter the ranking, e.g. 'trend'")),
      },
      ["ticker", "sector", "kind"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_earnings_workup",
    description: "Everything precomputed about a company's earnings: next report date, consensus EPS and revenue, the last report's surprise and next-day stock move vs SPY, KPIs to watch with their quotes, the scorecard of the latest results filing (actuals vs consensus, guidance given and whether last quarter's guidance was met) and the sector's beat rate this season. Use first for earnings previews, reviews and 'did they beat'.",
    parameters: obj({ ticker: str("Covered ticker") }, ["ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_data_coverage",
    description: "What FiledUnder holds for one company, by kind of data (statements, filing detail, SEC filing index, earnings releases, filing changes, insider trades, prices, analyst estimates, options, alt data, IR documents, IR figures, call transcripts, commitments, supply links, tagged customer shares, supply intelligence, reports): complete, partial, not stored yet, stopped or not applicable, each with its count, newest date and the reason. Call it whenever another tool comes back empty or thin for a company, and before saying a company has no calls, no supply links, no IR figures, no estimates or no options: 'not stored yet' is a gap in the app's data, not a fact about the company. Also answers 'what do you have on X' and 'how complete is your data on X'.",
    parameters: obj({ ticker: str("Covered ticker") }, ["ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_earnings_season",
    description: "The earnings season tracker across all covered companies: beat rates and median surprise and move by sector, the biggest positive and negative stock reactions vs SPY, who reports next, and cross-company KPI moves. Use for 'how is earnings season going', 'who reports this week', sector reads.",
    parameters: obj({ sector: nullable(str("Optional sector filter")) }, ["sector"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_quant_profile",
    description: "What the Technicals page (/app/markets?symbol=TICKER) shows for a stock, computed in the app with the page's own analysis: its read (trend, momentum, stretch, volatility, volume, each with its figures) and verdict, the basis of the verdict, every condition in force tested on the stock's own history (independent cases, log excess and bootstrap interval, false-discovery-adjusted q, the checks it passed and the first it failed), the smallest effect the test could detect at 5, 20 and 60 days (how far the average return after a condition must differ from days without it to have an even chance of showing up as reliable), the cross-company record of chart events in force, and the rules for 'reliable'. 'No statistically reliable signal' is a normal result and not evidence that nothing is there; give figures as the record, never as a forecast or a buy or sell signal. Also the pipeline's technical scan state with each recent event's tested cross-company verdict, the most and least correlated stocks over a year, FINRA short interest and days to cover, off-exchange volume share, special-situation flags and the 30-day brief. Use for 'how does it trade', 'what moves with it', risk and positioning, and before any trade idea.",
    parameters: obj({ ticker: str("Covered ticker") }, ["ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "search_doc_tables",
    description: "Tables parsed (Docling, with layout) out of the company's IR PDFs: supplements, releases and decks, newest documents first. Returns the best-matching tables as rows with page number and source link. Use when you need a whole table (a segment schedule, a credit table, a capital table, guidance table) rather than one KPI.",
    parameters: obj(
      {
        ticker: str("Covered ticker"),
        query: str("Words in the table's caption, header or row labels, e.g. 'net charge-offs by portfolio'"),
        doc_query: nullable(str("Words to pick documents, e.g. 'Q3 2026 supplement'; null for the newest")),
        max_docs: nullable({ type: "number", description: "Documents to search (default 4, max 8)" }),
        max_tables: nullable({ type: "number", description: "Tables to return (default 3, max 6)" }),
      },
      ["ticker", "query", "doc_query", "max_docs", "max_tables"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_call_analysis",
    description: "Analysed earnings calls for a company from its own transcripts: a summary, every guidance figure given (metric, period, range, verbatim quote and page), what changed since the prior call, themes with sentiment and quotes, and how much each executive hedged. Lists recent calls not analysed yet with their document ids. Use for guidance, management tone, 'what did they say about X' and call-over-call changes, before get_earnings_call.",
    parameters: obj(
      {
        ticker: str("Covered ticker"),
        calls: nullable({ type: "number", description: "Analysed calls to return, newest first (default 2, max 4)" }),
        event_type: nullable({ type: "string", enum: ["earnings", "all"] }),
      },
      ["ticker", "calls", "event_type"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_call_themes",
    description: "How often each of 26 themes (pricing, demand, margins, tariffs, AI, capital allocation, labor, credit...) came up on earnings calls by sector and quarter, with average sentiment. Use for cross-company questions like 'are industrials more worried about tariffs this quarter' or 'which sectors talk about AI'.",
    parameters: obj({ theme: nullable(str("Theme id or words, e.g. 'tariffs'; null for all")), sector: nullable(str("Sector filter")) }, ["theme", "sector"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_trial_catalysts",
    description: "Registered clinical trials (ClinicalTrials.gov) for covered drug and device companies with phase, status, enrollment, interventions and primary completion date. With a ticker: all its trials. With ticker null: trials whose primary completion falls within the next N days, i.e. the upcoming data catalyst calendar.",
    parameters: obj(
      {
        ticker: nullable(str("Covered ticker, or null for the calendar")),
        days: nullable({ type: "number", description: "Calendar window in days (default 120)" }),
        phase: nullable({ type: "string", enum: ["P1", "P2", "P3", "P4", "P1/P2", "P2/P3"] }),
      },
      ["ticker", "days", "phase"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_analyst_track_record",
    description: "Sell-side analysts who cover a company, ranked by their historical rating accuracy (success rate, average return of their calls, number of ratings). Use to weigh an upgrade, downgrade or price target by who made it.",
    parameters: obj({ ticker: str("Covered ticker") }, ["ticker"]),
    strict: true,
  },
  {
    type: "function",
    name: "get_supply_chain",
    description: "Named customers, suppliers, partners and competitors for a covered company from 10-K text (both its own filing and filings that name it), with stated revenue share %, the counterparty's stated dollar figure by kind (revenue, purchases or contract value are flows; guarantees, investments, financing and other figures are marked not a flow), single source only where the sentence says sole source (else stated dependency), financing, acquisition or regulator ties labelled as not trade, only the regions the sentence names, risk and accession, the app address that opens each name selected, plus the end-to-end value chain (suppliers' suppliers → … → customers' customers, each edge with its relationship type, products, share, dollars and filings). flow narrows the chain: making = supply base upstream + buyers using the goods as parts; selling = route to market; tech = cloud/licensing/co-development. product keeps only links whose stated product contains that text (e.g. 'wafers', 'lithium'). Also returns curated issuer disclosures with source and stage; distinguish consecutive legs from parallel inputs to a common recipient.",
    parameters: obj(
      {
        ticker: str("Covered ticker"),
        relation: nullable({ type: "string", enum: ["customer", "supplier", "partner", "competitor"] }),
        flow: nullable({ type: "string", enum: ["all", "making", "selling", "tech"] }),
        product: nullable(str("Product text to filter the chain by")),
        depth: nullable({ type: "integer", enum: [1, 2, 3] }),
      },
      ["ticker", "relation", "flow", "product", "depth"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "simulate_supply_shock",
    description: "Propagate a demand/output shock at one company through disclosed supply-chain links: suppliers lose sales sized by their stated revenue share or stated flow; customers face supply disruption. Trade links only: financing, acquisition and regulator ties are left out. Two steps out.",
    parameters: obj({ ticker: str("Ticker to shock"), shock_pct: { type: "number", description: "Size of drop, e.g. 20 for -20%" } }, ["ticker", "shock_pct"]),
    strict: true,
  },
  {
    type: "function",
    name: "navigate_to",
    description:
      "Open a page in the user's FiledUnder app (only works in the side-panel assistant). Use when the user asks to show, open or go to something, or when a page would help them see your answer. dashboard opens Overview (/app), docs opens Office Studio (/app/office), ideas opens Trade ideas. Call pages by their sidebar and tab names, never 'dashboard' or 'docs'. For other pages (Signals tabs, Settings, Plan and billing) use go_to_path.",
    parameters: obj(
      {
        page: { type: "string", enum: ["dashboard", "company", "financials", "segments", "valuation", "filings", "filing_changes", "reports", "insiders", "calls", "ir", "supply_chain", "ideas", "markets", "macro", "sectors", "research", "theses", "docs", "companies", "hedge_funds", "alt_data"] },
        ticker: nullable(str("Ticker for company pages and supply_chain")),
      },
      ["page", "ticker"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "start_tour",
    description: "Start the interactive guided tour of FiledUnder (search, watchlist, click-to-source, IR KPIs, assistant, Office Studio). Use when the user asks to be shown around, is new, or asks how the app works in general.",
    parameters: obj({}, []),
    strict: true,
  },
  {
    type: "function",
    name: "open_shortcuts",
    description: "Open the keyboard shortcuts sheet. Use when the user asks about shortcuts or faster navigation.",
    parameters: obj({}, []),
    strict: true,
  },
  {
    type: "function",
    name: "get_page_context",
    description: "What the user is looking at right now in the app: URL, page title and visible text. Call this first when the user says 'this', 'here', 'this page' or 'this company'.",
    parameters: obj({}, []),
    strict: true,
  },
  {
    type: "function",
    name: "update_plan",
    description:
      "Publish or revise your working plan and notes (shown live to the user). Call at the start of any multi-step task, and again whenever you learn something that changes the plan, finish a step, or need to restart with a different approach. Keep it short.",
    parameters: obj(
      {
        goal: str("One-line restatement of what the user actually needs"),
        steps: { type: "array", items: obj({ title: str("Step"), status: { type: "string", enum: ["todo", "doing", "done", "dropped"] } }, ["title", "status"]) },
        notes: str("Key findings so far, open questions, contradictions (empty string if none)"),
      },
      ["goal", "steps", "notes"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "ask_user",
    description:
      "Pause and ask the user a clarifying question when the request is genuinely ambiguous or a choice materially changes the work (ticker, time period, scenario, which of several readings). Offer 2-4 short options. Don't ask what you can find out yourself.",
    parameters: obj({ question: str("The question"), options: { type: "array", items: { type: "string" } } }, ["question", "options"]),
    strict: true,
  },
  {
    type: "function",
    name: "web_map",
    description: "List URLs on a website (sitemap discovery), optionally filtered by a keyword, e.g. to find a company's IR press-release or presentation pages before reading them.",
    parameters: obj({ url: str("Site root, e.g. https://investor.nvidia.com"), search: nullable(str("Keyword to rank/filter URLs")) }, ["url", "search"]),
    strict: true,
  },
  {
    type: "function",
    name: "web_crawl",
    description: "Read several pages of one site at once (bounded crawl, max 25 pages, ~45s). Use when the answer is spread across a section of a site. Prefer web_map + read_webpage for targeted reads.",
    parameters: obj({ url: str("Start URL"), limit: { type: "integer", description: "Max pages 1-25" }, include_paths: nullable({ type: "array", items: { type: "string" }, description: "Regex path filters, e.g. ['/news/.*']" }) }, ["url", "limit", "include_paths"]),
    strict: true,
  },
  {
    type: "function",
    name: "web_extract",
    description: "Extract structured data from one web page with a prompt (e.g. 'all contract awards with date, value, counterparty'). Returns JSON. Good for tables, lists and pricing pages.",
    parameters: obj({ url: str("Page URL"), prompt: str("What to extract and in what shape") }, ["url", "prompt"]),
    strict: true,
  },
  {
    type: "function",
    name: "fetch_url",
    description: "Raw HTTP GET of a public URL: JSON/CSV APIs (e.g. data.sec.gov, api.stlouisfed.org, government open-data endpoints), robots, plain text. No JavaScript rendering; use read_webpage for normal pages and PDFs. Pipe large results into run_code by pasting the relevant part.",
    parameters: obj({ url: str("Full https URL") }, ["url"]),
    strict: true,
  },
  // ── On-page agency (side-panel assistant only). Every action carries a short `why`, shown to the user. ──
  {
    type: "function",
    name: "scroll_to",
    description:
      "Scroll the user's page to a section, heading, tab label or phrase so they can see what you are talking about. Use after navigate_to or when the answer refers to something on the current page. Find targets with get_page_context (its outline lists section names).",
    parameters: obj(
      {
        target: str("Section name, heading text, phrase on the page, or a data attribute like data-section=gaps"),
        kind: { type: "string", enum: ["auto", "heading", "text", "section", "selector"], description: "How to match target; auto tries sections/headings, then text" },
        why: str("One short line for the user, e.g. 'Scrolling to Gaps to check the open one at $182'"),
      },
      ["target", "kind", "why"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "highlight",
    description:
      "Outline the element you are discussing on the user's page, with a short callout label. Scrolls it into view. Each highlight becomes a numbered stop that stays on the page and that the user can replay; the result gives its number. Use it when pointing at a number, row, chart or section, and cite the stop in your answer as [short phrase](pin:N).",
    parameters: obj(
      {
        target: str("Section name, heading, or exact phrase/number shown on the page"),
        kind: { type: "string", enum: ["auto", "heading", "text", "section", "selector"] },
        label: str("Callout text, under 80 characters, stating the takeaway, e.g. 'Open gap $182-$186, unfilled'"),
        near: nullable(str("Section or heading the target sits in, when the same text or number appears more than once on the page; null otherwise")),
        why: str("One short line for the user"),
      },
      ["target", "kind", "label", "near", "why"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "get_site_map",
    description: "Every page in the app with its path and what is on it, plus the tabs of a company page. Call it when the user asks where something is, or before go_to_path.",
    parameters: obj({}, []),
    strict: true,
  },
  {
    type: "function",
    name: "go_to_path",
    description: "Open any app page by its path from get_site_map, e.g. /app/screener, /app/companies/NVDA/insiders, /app/markets?symbol=NVDA, /app/supply-chain?t=NVDA&view=chain&iso=path:TSM>NVDA>HPE or a sector page such as /app/sectors/Energy. Only real app pages open.",
    parameters: obj({ path: str("Path starting with /app"), why: str("One short line for the user") }, ["path", "why"]),
    strict: true,
  },
  {
    type: "function",
    name: "find_on_page",
    description: "Search the text of the user's current page, like grep. Returns each match with the line it is in, its section and element, and whether it is on screen. Use it to find a number, a name or a label before pointing at it, or to check whether something is on the page at all.",
    parameters: obj({ query: str("Phrase to find, or a regular expression when regex is true"), regex: { type: "boolean", description: "Treat query as a case-insensitive regular expression, e.g. \\$\\d+\\.\\dB" }, limit: { type: "integer", description: "Max matches to return, 1-40" } }, ["query", "regex", "limit"]),
    strict: true,
  },
  {
    type: "function",
    name: "read_table",
    description: "Read a table on the user's current page as rows of cells, header first. Use it when you need exact figures from a table instead of the page's loose text.",
    parameters: obj({ target: str("Section name or heading the table sits under"), max_rows: { type: "integer", description: "Max rows, 1-200" } }, ["target", "max_rows"]),
    strict: true,
  },
  {
    type: "function",
    name: "inspect_element",
    description: "Inspect one element on the user's page: its tag and attributes, the component it belongs to, the section path down to it, what it holds (table, charts), its controls and which are on, and where it is. Use it when the user asks what a part of the page is or how to use it.",
    parameters: obj({ target: str("Section name, heading or phrase on the page"), kind: { type: "string", enum: ["auto", "heading", "text", "section", "selector"] } }, ["target", "kind"]),
    strict: true,
  },
  {
    type: "function",
    name: "set_layout",
    description: "Make room on the user's screen while you show them something: collapse the left sidebar and/or narrow your own panel. Use it before a guide on a wide table or chart, or when a tool says the target does not fit. Both return to the user's setting when you finish.",
    parameters: obj(
      { sidebar: { type: "string", enum: ["collapse", "expand", "keep"] }, panel: { type: "string", enum: ["compact", "normal", "keep"] }, why: str("One short line for the user") },
      ["sidebar", "panel", "why"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "guide",
    description:
      "Walk the user through the current page in ONE call: an ordered list of 1-4 stops (up to 8 only when the user asks for the whole page at once). Each stop is scrolled into view, outlined and numbered in turn with a short pause between them, and stays on the page with its explanation beside it so the user can step back and forth. Use this instead of several highlight calls whenever you explain a page, a table or a chart, or point at more than one thing. Order stops top to bottom. Call get_page_context first to get real targets. A stop behind a tab or range toggle can name it in click. Pass 2 to 4 next moves in replies; they show as buttons under your answer, so you do not need suggest_replies as well.",
    parameters: obj(
      {
        stops: {
          type: "array",
          items: obj(
            {
              target: str("Section name, heading, or exact phrase/number shown on the page. For a figure, its label or value as shown, not the page title"),
              kind: { type: "string", enum: ["auto", "heading", "text", "section", "selector"] },
              near: nullable(str("Section the target sits in, when the same text or number appears more than once; null otherwise")),
              click: nullable(str("Visible label of a tab or toggle to press first so the target is showing, e.g. 'Quarterly'; null otherwise")),
              label: str("Callout on the page, eight words or fewer, stating the takeaway, e.g. 'Gross margin down 210bp YoY'"),
              explain: str("One plain spoken sentence, 25 words or fewer: what this is and why it matters here"),
            },
            ["target", "kind", "near", "click", "label", "explain"],
          ),
        },
        replies: nullable({ type: "array", items: str("What the user would say next, six words or fewer, e.g. 'Go deeper on margins'") }),
        why: str("One short line for the user"),
      },
      ["stops", "replies", "why"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "suggest_replies",
    description:
      "Offer the user 2 to 4 short next moves as tappable buttons under your answer, so the conversation can go where they want: a deeper look at what you just showed, the next part of the page, a related check. Call it once, last, right before your final answer, whenever you end a turn with a question or there is an obvious next step. Each option is what the user would say, in their words.",
    parameters: obj(
      {
        options: { type: "array", items: str("What the user would say, six words or fewer, e.g. 'Go deeper on margins'") },
        why: str("One short line for the user"),
      },
      ["options", "why"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "read_section",
    description: "Read the text of one section of the user's current page (the card or block under a heading), in more detail than get_page_context.",
    parameters: obj(
      { target: str("Section name or heading"), kind: { type: "string", enum: ["auto", "heading", "text", "section", "selector"] }, why: str("One short line for the user") },
      ["target", "kind", "why"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "click",
    description:
      "Press a safe in-app control on the user's page: a tab, a range toggle (1Y/5Y), a chart layer toggle, a segmented control, an expandable row, or an in-app link. Refuses form submits, typing, external links and anything with side effects (delete, buy, share, sign out).",
    parameters: obj({ target: str("Visible label of the control, e.g. 'Quarterly' or '5Y'"), why: str("One short line for the user") }, ["target", "why"]),
    strict: true,
  },
  {
    type: "function",
    name: "show_canvas",
    description: "Open (or close) the wide canvas beside the chat, on a tab: views (dashboards you rendered), browser (live web browsers), files (deliverables).",
    parameters: obj({ open: { type: "boolean" }, tab: { type: "string", enum: ["views", "browser", "files"] }, why: str("One short line for the user") }, ["open", "tab", "why"]),
    strict: true,
  },
  {
    type: "function",
    name: "render_view",
    description:
      "Render a view into the canvas (Datawrapper-style: title, subtitle, source line, data-table toggle). `spec` is a JSON string of ONE view. " +
      "Every view takes optional title, subtitle, source (e.g. 'SEC 10-K filings'), span (1-4 grid columns; default 4 for tables/kpis/candles, 2 for charts). " +
      "Charts with axes take annotations {lines:[{axis:'y',value:0.2,label:'Target'}], points:[{x:'FY24',y:60.9e9,label:'Blackwell ramp'}], ranges:[{axis:'x',from:'2020-03',to:'2020-06',label:'COVID'}]}. Units: $ % x bp ''. " +
      "Types: " +
      "kpis {items:[{label,value,unit,delta,note}]} | " +
      'chart {chart:"line"|"bar"|"area"|"combo"|"stacked"|"stacked100", x:"period", series:[...], data:[{period:"FY24",NVDA:60.9e9}], unit; combo adds lineSeries:[...] (right axis) and rightUnit} | ' +
      'hbar (ranked horizontal bars) {items:[{label,value}], unit, sort:"desc", highlight:["NVDA"]} | ' +
      "scatter {xLabel, yLabel, xUnit, yUnit, points:[{x,y,label,size,group}], regression:true} | " +
      "histogram {values:[...], bins, unit} | " +
      'heatmap (e.g. monthly returns by year) {rows:["2024","2025"], cols:["Jan",...], values:[[0.02,null,...]], unit:"%", diverging:true} | ' +
      'waterfall (bridge) {steps:[{label:"FY25 EBIT",value:100,total:true},{label:"Price",value:12},{label:"FY26 EBIT",value:112,total:true}], unit} | ' +
      'sparktable {columns:[{key:"t",label:"Ticker",kind:"text"},{key:"px",label:"1Y",kind:"spark"},{key:"ret",label:"1Y return",kind:"delta"},{key:"pe",label:"P/E",kind:"x"}], rows:[{t:"NVDA",px:[...closes],ret:0.42,pe:48}]} (kinds: text num $ % x spark delta) | ' +
      'candles {bars:[{t:"2026-11-02",o,h,l,c,v}], overlays:[{name:"SMA50",values:[...same length as bars]}], bands:[{from:180,to:186,label:"Open gap"}], events:[{t,label}]} | ' +
      "treemap {items:[{label,value,group,change}]} | donut (2-6 parts only) {parts:[{label,value}]} | " +
      'multiples (one small chart per item) {chart:"line"|"bar"|"area", items:[{title:"NVDA",data:[{x,y}]}], sharedY} | ' +
      'timeline {events:[{date,label,detail,tone:"positive"|"negative"|"neutral"}]} | cards (side-by-side comparison, 2-4) {items:[{title,subtitle,metrics:[{label,value,unit,delta}]}]} | ' +
      'mermaid (flowchart/sequence/org diagrams) {code:"flowchart LR\\n  A[Supplier] --> B[NVDA]"} | graph (network) {nodes:[{id,label,group}], edges:[{from,to,label,weight}], directed} | ' +
      "table {columns, rows} | note {markdown} | code {code, stdout, result} | image {src, caption} | file {fileId} | " +
      "dashboard {title, sections:[{heading, columns:1-4, items:[views with span]}]} or {tabs:[{label, sections:[...]}]}: a full layout such as a KPI row, then a 2-up, then a full-width table. " +
      "Use only numbers from tool outputs; deltas and % values as fractions (0.12 = 12%); values full, not pre-scaled. Pick the chart that fits: trend → line, composition → stacked or treemap, ranking → hbar, relationship → scatter, distribution → histogram, bridge → waterfall, price action → candles. " +
      "A rejected spec comes back as an error with a fix hint: correct it and call render_view once more. The result includes a self-check; fix reported problems.",
    parameters: obj({ spec: str("JSON string of one view spec"), why: str("One short line for the user") }, ["spec", "why"]),
    strict: true,
  },
  {
    type: "function",
    name: "create_file",
    description:
      "Make a downloadable file for the user, shown as a file card in the canvas: csv or xlsx (columns + rows), md (content = markdown), json (content = JSON text, or columns + rows). Use for tables, models, memos and data the user wants to keep.",
    parameters: obj(
      {
        format: { type: "string", enum: ["csv", "xlsx", "md", "json"] },
        name: str("File name without extension, e.g. 'semis-rnd-intensity'"),
        columns: nullable({ type: "array", items: { type: "string" }, description: "Header row (csv/xlsx/json-from-rows)" }),
        rows: nullable({ type: "array", items: { type: "array", items: { type: ["string", "number", "boolean", "null"] } }, description: "Data rows, same length as columns" }),
        content: nullable(str("Markdown or JSON text")),
        why: str("One short line for the user"),
      },
      ["format", "name", "columns", "rows", "content", "why"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "browser_task",
    description:
      "Start real web browsers (Browser Use cloud agents) that click, scroll, log through multi-page sites, fill search boxes, download files and take screenshots. Up to 4 run in parallel, each with its own goal. Use when read_webpage/web_extract can't do it: interactive sites, JS apps, paginated tables, downloading reports/CSVs, visual checks. The user watches them live in the chat panel and can take over (e.g. a login). Prefer read_webpage/web_extract first and say why a browser is needed. Any figure you use from a browser must cite the page URLs it came from. Limit: 40 runs per user per day. Returns task ids; then poll browser_status until done.",
    parameters: obj(
      {
        tasks: {
          type: "array",
          items: obj(
            { goal: str("Concrete goal with what to return, e.g. 'On investor.nvidia.com find the latest 10-Q PDF, download it and report its filing date'"), start_url: nullable(str("Optional URL to start at")), screenshot: { type: "boolean", description: "Save a screenshot of the most relevant page" }, output_schema: nullable(str("Optional JSON shape for the final answer, e.g. '{\"rows\":[{\"quarter\":\"\",\"revenue\":0}],\"sources\":[\"url\"]}' so results come back as a table")) },
            ["goal", "start_url", "screenshot", "output_schema"],
          ),
        },
        mode: { type: "string", enum: ["fast", "thorough"], description: "fast for simple lookups; thorough for long, multi-step work" },
        why: str("One short line for the user"),
      },
      ["tasks", "mode", "why"],
    ),
    strict: true,
  },
  {
    type: "function",
    name: "browser_status",
    description: "Progress of browser tasks: status, current page, recent steps, extracted text and the final result when done. Waits up to ~25s for progress before returning.",
    parameters: obj({ task_ids: { type: "array", items: { type: "string" } }, why: str("One short line for the user") }, ["task_ids", "why"]),
    strict: true,
  },
  {
    type: "function",
    name: "browser_files",
    description: "List files a browser task downloaded or saved (screenshots, PDFs, CSVs) and add them to the canvas as file cards. Text files are returned inline (truncated).",
    parameters: obj({ task_id: str("Browser task id"), why: str("One short line for the user") }, ["task_id", "why"]),
    strict: true,
  },
  {
    type: "function",
    name: "browser_import_file",
    description: "Save a file a browser downloaded (already collected with browser_files) into the user's Office Studio, so it opens in Writer (.docx), Sheets (.xlsx), Slides (.pptx) or PDF Studio (.pdf). Returns the new Office file id.",
    parameters: obj({ file_id: str("Canvas file id from browser_files"), title: str("Title for the Office file"), why: str("One short line for the user") }, ["file_id", "title", "why"]),
    strict: true,
  },
  {
    type: "function",
    name: "browser_stop",
    description: "Stop a running browser task.",
    parameters: obj({ task_id: str("Browser task id"), why: str("One short line for the user") }, ["task_id", "why"]),
    strict: true,
  },
] as const;

export type ToolName = (typeof TOOL_DEFS)[number]["name"];

export const TOOL_LABELS: Record<string, string> = {
  get_coverage: "Checked coverage",
  get_kpis: "Pulled KPIs",
  get_setups: "Checked short-term setups",
  get_autopilots: "Checked the autopilots",
  get_kpi_signals: "Checked KPI signals",
  get_earnings_workup: "Pulled earnings workup",
  get_earnings_season: "Read earnings season",
  get_quant_profile: "Pulled market profile",
  search_doc_tables: "Searched document tables",
  get_call_analysis: "Read call analysis",
  get_call_themes: "Read call themes",
  get_trial_catalysts: "Checked trial catalysts",
  get_analyst_track_record: "Checked analyst records",
  get_financials: "Pulled financials",
  get_segments: "Pulled segments",
  get_filing_detail: "Read filing detail",
  get_exposures: "Compared exposures",
  get_options: "Read options market",
  list_filings: "Listed filings",
  read_filing: "Read filing",
  search_filings: "Searched EDGAR",
  get_price_history: "Analyzed prices",
  get_quotes: "Fetched quotes",
  get_insider_trades: "Pulled insider trades",
  get_macro: "Pulled FRED series",
  get_news: "Read headlines",
  web_search: "Searched the web",
  web_research: "Researched the web",
  read_webpage: "Read web page",
  get_earnings_call: "Read earnings call",
  search_calls: "Searched earnings calls",
  screen_companies: "Screened companies",
  run_code: "Ran code",
  get_alt_data: "Read alt data",
  search_official_sources: "Searched official sources",
  inspect_official_source: "Inspected native fields",
  query_official_records: "Read native records",
  get_supply_chain: "Mapped supply chain",
  get_hedge_fund_data: "Read hedge fund data",
  get_treasury_auctions: "Read Treasury auctions",
  get_promises: "Check management promises",
  get_alerts: "Read watchlist alerts",
  get_estimates: "Read analyst estimates",
  get_filing_changes: "Compared filings",
  get_industry_workup: "Read industry evidence",
  get_company_dossier: "Built company dossier",
  get_data_coverage: "Checked what is stored",
  simulate_supply_shock: "Simulated shock",
  navigate_to: "Opened page",
  get_page_context: "Read your screen",
  start_tour: "Start the tour",
  open_shortcuts: "Show shortcuts",
  update_plan: "Planned",
  ask_user: "Asked you",
  web_map: "Mapped site",
  web_crawl: "Crawled site",
  web_extract: "Extracted data",
  fetch_url: "Fetched URL",
  scroll_to: "Scrolled",
  highlight: "Highlighted",
  guide: "Walked the page",
  suggest_replies: "Offered next steps",
  get_site_map: "Read the site map",
  go_to_path: "Opened page",
  find_on_page: "Searched the page",
  read_table: "Read table",
  inspect_element: "Inspected element",
  set_layout: "Made room",
  read_section: "Read section",
  click: "Pressed",
  show_canvas: "Opened canvas",
  render_view: "Rendered view",
  create_file: "Created file",
  browser_task: "Started browser",
  browser_status: "Checked browser",
  browser_files: "Collected files",
  browser_stop: "Stopped browser",
  browser_import_file: "Saved to Office Studio",
  reasoning: "Thought",
};

/** Present-tense labels for running tools. */
export const TOOL_RUNNING: Record<string, string> = {
  get_coverage: "Checking coverage",
  get_kpis: "Pulling KPIs",
  get_setups: "Checking short-term setups",
  get_autopilots: "Checking the autopilots",
  get_kpi_signals: "Checking KPI signals",
  get_earnings_workup: "Pulling earnings workup",
  get_earnings_season: "Reading earnings season",
  get_quant_profile: "Pulling market profile",
  search_doc_tables: "Searching document tables",
  get_call_analysis: "Reading call analysis",
  get_call_themes: "Reading call themes",
  get_trial_catalysts: "Checking trial catalysts",
  get_analyst_track_record: "Checking analyst records",
  get_financials: "Pulling financials",
  get_segments: "Pulling segments",
  get_filing_detail: "Reading filing detail",
  get_exposures: "Comparing exposures",
  get_options: "Reading options market",
  list_filings: "Listing filings",
  read_filing: "Reading filing",
  search_filings: "Searching EDGAR",
  get_price_history: "Analyzing prices",
  get_quotes: "Fetching quotes",
  get_insider_trades: "Pulling insider trades",
  get_macro: "Pulling FRED series",
  get_news: "Reading headlines",
  web_search: "Searching the web",
  web_research: "Researching the web",
  read_webpage: "Reading web page",
  get_earnings_call: "Reading earnings call",
  search_calls: "Searching earnings calls",
  screen_companies: "Screening companies",
  run_code: "Running code",
  get_alt_data: "Reading alt data",
  search_official_sources: "Searching official sources",
  inspect_official_source: "Inspecting native fields",
  query_official_records: "Reading native records",
  get_supply_chain: "Mapping supply chain",
  get_hedge_fund_data: "Reading hedge fund data",
  get_treasury_auctions: "Reading Treasury auctions",
  get_promises: "Checking management promises",
  get_alerts: "Reading watchlist alerts",
  get_estimates: "Reading analyst estimates",
  get_filing_changes: "Comparing filings",
  get_industry_workup: "Reading industry evidence",
  get_company_dossier: "Building company dossier",
  get_data_coverage: "Checking what is stored",
  simulate_supply_shock: "Simulating shock",
  navigate_to: "Opening page",
  get_page_context: "Reading your screen",
  start_tour: "Starting the tour",
  open_shortcuts: "Opening shortcuts",
  ask_user: "Waiting for you",
  web_map: "Mapping site",
  web_crawl: "Crawling site",
  web_extract: "Extracting data",
  fetch_url: "Fetching URL",
  scroll_to: "Scrolling",
  highlight: "Highlighting",
  guide: "Walking you through the page",
  suggest_replies: "Lining up next steps",
  get_site_map: "Reading the site map",
  go_to_path: "Opening page",
  find_on_page: "Searching the page",
  read_table: "Reading table",
  inspect_element: "Inspecting element",
  set_layout: "Making room",
  read_section: "Reading section",
  click: "Pressing",
  show_canvas: "Opening canvas",
  render_view: "Rendering view",
  create_file: "Creating file",
  browser_task: "Starting browser",
  browser_status: "Browsing",
  browser_files: "Collecting files",
  browser_stop: "Stopping browser",
  browser_import_file: "Saving to Office Studio",
};

/** Plural nouns for grouped finished calls: "Read 4 web pages". */
export const TOOL_GROUP: Record<string, [string, string]> = {
  search_official_sources: ["Searched", "official source pages"],
  inspect_official_source: ["Inspected", "official sources"],
  query_official_records: ["Read", "native record pages"],
  read_webpage: ["Read", "web pages"],
  read_filing: ["Read", "filings"],
  get_financials: ["Pulled financials for", "companies"],
  get_price_history: ["Analyzed", "price histories"],
  web_research: ["Ran", "web searches"],
  web_search: ["Ran", "web searches"],
  web_extract: ["Extracted", "pages"],
  fetch_url: ["Fetched", "URLs"],
  highlight: ["Highlighted", "items"],
  scroll_to: ["Scrolled to", "sections"],
  render_view: ["Rendered", "views"],
  create_file: ["Created", "files"],
  browser_status: ["Checked browsers", "times"],
  run_code: ["Ran code", "times"],
  get_earnings_call: ["Read", "earnings calls"],
  search_calls: ["Searched calls", "times"],
  read_section: ["Read", "sections"],
  get_kpis: ["Pulled KPIs for", "queries"],
  search_doc_tables: ["Searched tables", "times"],
};
