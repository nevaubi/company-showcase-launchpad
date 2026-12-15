# Filed Under: roadmap

One item at a time, top to bottom. Reasons and designs: `docs/integration-plan.md`. What is stored and
what is missing, measured: `docs/data-estate.md`. History to 27 Nov 2026: `docs/roadmap-archive-2026-11.md`.

## Waiting on the owner

- [x] AI credit: refilled (owner, 27 Nov).
- [x] Vendor content: may be shown with the vendor named as the source (owner, 27 Nov). Collection of phases A, B and C released by the owner on 15 Dec.
- [x] Options: Yahoo Finance or Firecrawl, not Cboe (owner, 27 Nov).
- [ ] Email sender domain for waitlist receipt and approval emails.

## Done on request, outside the order

- [x] Supply chain page (owner, 15 Dec): "What stands out" list in the Evidence tab, a brief and previous/next stepping for an open name, and linked highlighting of a company listed under several relations. Open note: an auditor named as a supplier by many companies leads the shared-supplier line (Apple: Ernst & Young); it is what the filings state, not filtered.

- [x] Supply chain page, second pass (owner, 15 Dec): Globe pop-ups and the selected bar say "Also a partner on this map" (checked on NVDA, AAPL, MSFT, AMZN); What stands out is laid out as cards with bars, with three make-up bars above and three new lines (share of 10% or more, most-named place, ties only the other company states); an Image control saves or copies a PNG of the map (all three views) and of What stands out. Open notes: logos fetched from another site are letters or blank plates in a picture; link sentences mostly name regions ("Asia-Pacific"), so a country rarely leads the place line.

## Now: investor-data pages, accurate and complete (owner, 27 to 28 Nov)

Every company page rebuilt from the documents already stored: no AI credit, nothing collected anew.

- [x] Save progress on request (owner, 28 Nov 01:35 UTC): everything committed; the push to the repository happens when the turn ends.
- [x] BAC and Citi pages fit the page limit again (12 and 40 quarters shown, the full archive kept for download).
- [x] Reader mistakes found on real releases and fixed, each with a test on the document: hidden cells shifting columns, another company's pro forma exhibit read as the company's own, cash flows read as balances, a nine-month statement listed as a second quarterly one, decimal money misread, the exchange-rate effect read as a rate.
- [x] Check marks: totals against their parts, results against their formula (gross profit, operating income, net income, total assets, change in cash against the three activity totals), older periods checked with the lines printed then; a failing check is shown only where the parts are proven.
- [x] Rows shown at the scale the company prints now; a row joined across releases that restate a comparative.
- [ ] Stopped at 01:58 UTC on 28 Nov when its hour ended (nothing restarts it): every existing page (797) rebuilt with the corrected rules, then first pages for the 957 companies that have stored releases and no page. `scripts/ir-rebuild-stale.ts --first`, eight at a time, BAC and C skipped. 800 rebuilt, none failed, 952 left. Those pages carry the rules as of commit `9bc42796`, not the newer release layouts; restart it only after the Netflix re-check below.
- [ ] In hand, written and passing the reader tests, not yet tried on the trial companies: more release layouts. Fiscal calendar from the SEC statement file where the filing index has no 10-Q or 10-K (103 companies read nothing without it), numeric dates ("9/30/2026"), month-and-year heads, a year alone under a dated title, three-column balance sheets, titles broken over two lines or behind "Schedule 1", statements carried on in a second table. On 160 companies with no page: nothing read for 33 before, 18 after; figures read up 22%.
- [ ] First thing on resuming: re-run the Netflix before/after comparison. The new layouts moved figures onto a release date (16 Jul 2026) and let a table borrow a statement's name; both are fixed in code (`periodLike`, statement-only naming) but not yet re-measured, and one Netflix total (streaming revenue, 2019) still has to be confirmed back at its old value. Then add a test on the real document for each new layout, and only then restart the rebuild with them.
- [ ] Next layouts, by how often the survey met them: a scale stated after or inside the table (Revolution Medicines, GEO, Tradeweb, Stepan); fiscal-quarter heads ("Third Quarter 2026", "Q3 2026", "Second Quarter of Fiscal 2027": Kirby, GEO, Pinterest, California Resources); five-quarter trend heads (Radian); titles "Results of operations" and "Condensed cash flow" (Piper Sandler, Bio-Techne).
- [ ] Then raise the build format and rebuild every page once more, so all of them carry the layouts above.
- [ ] Audit of every rebuilt page (`scripts/ir-audit.ts`): companies with a failing check, a missing statement or thin history, worked through by how many companies share the cause.
- [ ] Known gaps from the trials: Progressive's month-ends (39 quarters against 44 before), UnitedHealth's image-only releases, NextEra's "Preliminary" captions, Procter & Gamble's titles, Home Depot's stray 1977 column, Microsoft's product revenue after the rebuild, thin sections at Costco and Tesla.
- [ ] Bank of America: 93 quarters are in the archive, 12 fit the page. Older periods loaded when the reader asks for them.
- [ ] Roll the saved-figure rewrite back on for the Render worker once the format is final (it is switched off there; this run happens in the workspace).

## Phase 0. Control

- [x] Vendor collector: stopped 27 Nov (owner), released 15 Dec for phases A, B, C, and **paused again by the owner on 15 Dec at 11:45 UTC** ("pause the vendor workflow for now and just integrate all the retrieved data so far"). Hold placed (`vendor-backfill`, lease 2099), sandbox run ended. It stopped in phase A at 1,776 of 1,844 companies with nothing left; phases B and C never started. Resume only when he asks: `bun scripts/lane-hold.ts release vendor-backfill`, then one-hour runs from the sandbox (`VENDOR_WORK_DIR=/root/vendor-backfill`), the Render worker being silent since 1 Dec. Firecrawl credit was at about 6,580 before the pause (resets 19 Dec).
- [ ] Lane board on Admin → Live worker: every lane as running, waiting or held, what it did last, Stop and Resume. Each lane's loop checks `isOwnerHold` before taking work (IR deep loop and its steps, official ingestion, official refresh, securitized credit, setup replay, bank sector, the three call lanes); add each to `HOLDABLE_LANES` in the same change.
- [ ] Worker resumes in place after a restart: vendor walk keeps its company; securitized-credit lane keeps what it has looked at; a `worker-deploy` row records each deploy. Deploy only when files the worker runs changed.
- [ ] Idle lanes sleep: the securitized-credit lane starts 1,301 processes a day with nothing to do.
- [x] Vendor collector repairs: existence by listing instead of downloading; an answer that can never come is recorded once and not asked again (232 expired, 210 not found on file); a cut-off kept page no longer ends the clean-up step. In the code and its 44 tests (checked 15 Dec). Still to see on the live run: a "withdrawals-cleaned" entry after phase A, then phases B and C starting.

## Phase 1. See coverage

- [ ] Coverage ledger: `corpus_coverage` filled daily by one SQL function; rules for "full" in `src/lib/coverage/corpora.ts` with a test each. Includes empty headline statement lines (market cap empty for 230 companies, net margin for 410): that list is the statement builder's defect queue.
- [ ] Admin → Data status: corpus by company matrix, and the list of companies missing each corpus.
- [ ] Company tabs: empty states that tell "not stored yet" from "does not exist".
- [ ] Assistant tool `get_data_coverage`.

## Phase 2. Calls and periods

- [ ] `call_documents` and `call_passages` derived from the call archive (5,131 calls), full-text search.
- [ ] Call turn as a source the panel opens; promise and outcome quotes open the stored turn.
- [ ] Call fill: the 145 companies with a transcript file in the IR store and no call in the app.
- [ ] `company_periods`: report, release and call per quarter by the existing release rule.
- [ ] Search across calls on the Calls page and for the assistant (`search_calls`).

## Phase 3. Joined pages

- [ ] Earnings tab: one row per quarter with the report, release, IR supplement, call, estimate before and reaction after.
- [ ] `call_mentions` (counterparty, segment, region) by whole-name match, verbatim sentence with its range.
- [ ] Supply chain: call sentences from both sides on every link; read the 735 companies with no links (needs AI credit).
- [ ] Quarter drivers: what management said about each segment, same quarter, verbatim.
- [ ] Setups and trade ideas: evidence drawer (bars that fired, earnings dates, insider buys, filing changes, alt-data changes).
- [ ] Filing insights for every company with a redline (1,742 instead of 79), by the existing rule-based score.

## Phase 4. Every item opens its source

- [ ] Official record and price bar open in the source panel.
- [ ] Close the gaps listed in the plan, section 5 (quarter-driver amounts, report market references, trade-idea evidence, brief facts, IR store documents without text).

## Now: bring the stored vendor archive into the app (owner, 15 Dec)

One dataset at a time, in this order. Every item is shown under the vendor's name, never as our SEC or IR figure; our own figures stay the record. Stored files only: no provider call, no credit.

- [x] Call transcripts (Fiscal.ai, 1,695 company files, 4,803 calls). `scripts/vendor-calls-import.ts` reproduces the 4,136 calls already in the call tables byte for byte and added the 96 missing ones (571 are left to the company's own or a published copy of the same call). The Calls page and the assistant's `get_earnings_call` now read the call tables as well as the issuer index: 1,709 companies have a call to read (651 before). Checked signed in on AAL (vendor only, "Transcript from Fiscal.ai") and HP (own archive first, vendor fills Q4 2026 and Q2 2026).
- [x] Call search across all stored calls (15 Dec): a Search calls panel on every company's Calls tab (this company or all companies, said by anyone, management or analysts), each result one speaker turn word for word that opens the call at that turn, calls older than the 12 tabs included; the assistant has `search_calls`. Checked signed in on TGT (45 turns for "tariff", a 2019 call opened at its turn), all companies (1,530 analyst turns) and a Fiscal.ai call (RRX, named as the vendor's). The assistant tool is not yet tried in a live chat. Seen while checking, not fixed: some company transcripts carry prepared remarks under "Operator" or the company's name as an analyst (stored turns, shown as stored); the browser still asks the retired partner service for company files on every page and falls back.
- [x] Segments and KPIs (Fiscal.ai, 1,365 companies; 15 Dec). The 648 companies with no figures of our own show a panel "Segments and KPIs from Fiscal.ai" on the IR data tab (quarterly or annual, the vendor's lines and units, retrieval day stated, no source link, said to be unchecked); checked signed in on ALGN and URBN, and that AAL (own figures) shows none. For the 717 with figures of our own, `scripts/vendor-kpis-diff.ts` wrote the private list (`datasets/ops/vendor-diff/segments-kpis.json`): 5,319 of 14,374 vendor lines paired by name, 89,599 figures compared, 74,902 agree, 14,697 differ (556 look like a scale slip, 197 a sign, 40 a percent written as a fraction); 156 companies had no line paired. Nothing was changed by it.
- [ ] From that list: work the 556 scale and 197 sign differences first (each is a candidate defect in our reading, e.g. AAL available seat miles for Q1 2020 and Q1 2021 stored 1,000,000 times too small), by how many companies share the cause; an Admin view of the list.
- [ ] Analyst rating changes and price targets (Benzinga, 1,797 companies; "Powered by Benzinga Data" must be shown): into the Estimates tab's analyst actions, which today come from the estimates source alone.
- [ ] Institutional and insider holders (Fiscal.ai, 1,796 and 1,794 companies): Ownership tab.
- [ ] Dividends and splits (EODHD, 1,802 and 1,801 companies) and the earnings calendar (1,842): dividend history, and dates for the earnings calendar where ours is empty.
- [ ] Statements (Fiscal.ai standardised and as-reported, 1,797 companies, 12.6 GB): private cross-check against our SEC-built statements (defect list of empty or differing headline lines); shown only as a labelled fallback where a company has no SEC-built statement at all.
- [ ] Adjusted metrics, ratios, shares outstanding (Fiscal.ai), company fundamentals (EODHD, 1.1 GB), company enrichment (Data Legion): decide per dataset after the above; nothing shown until then.
- [ ] Vendor call dates as a search list for our own call collector.

## Phase 6. One copy per subject

- [ ] Mirror the partner-only products so no page depends on the partner being up.
- [ ] Move pages that read a partner copy of filing changes, estimates or alt data to our tables.

## Repairs (any time a lane is free)

- [ ] Supply intelligence stuck at "retry 6: interrupted" since 20 Nov (47 companies covered): one company at a time, place kept.
- [ ] Analytics publish times out at 30 minutes (9 of 10 runs); prose reader times out at 2 hours: split and continue.
- [x] IR rebuild: BAC and C payloads over the size limit (bounded 27 Nov; older BAC periods on demand is listed under "Now").
- [ ] EIA table T01.10: "undefined is not a function" on refresh; published snapshot (78 rows) untouched.
- [ ] FRED refresh: download deadline; baseline and pointer untouched.
- [ ] Setup replay holds: HUBB and WLY have a source bar on 5 May 2021 with the low above the open; 62 companies with too short a history; 5 delisted.
- [ ] IR documents: 78,326 without a date.

## Carried over, not scheduled

- IR reader: spoken KPIs in call transcripts; words as numbers; 12-week column dates; fragmented segment lines; label merging for deep-built companies.
- Product: cross-company KPI matrix and industry deep dives; interactive financial model and Excel model export; call tone; monitors and scheduled deliverables; live earnings call; insurer template; filing alerts by email.
- Alt data: patents, lobbying, EPA enforcement, court dockets (keys or matching needed).
- Options: test IV-rank rules through the setups gate once 60 trading days are recorded.
