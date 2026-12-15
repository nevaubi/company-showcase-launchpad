import { requireAppAccess } from "@/lib/app-access-middleware";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { coverageOf } from "@/lib/coverage";
import type { transcriptStatistics } from "./transcripts/statistics";
import type { ParsedTranscript, TranscriptRef } from "@/lib/transcripts/parse";
import { SEARCH_MAX, SEARCH_WHO, type CallSearchResult } from "@/lib/transcripts/search";

export interface EarningsTranscript extends ParsedTranscript, TranscriptRef {
  ticker: string;
  title: string;
  source: string;
  fetchedAt: string;
  statistics?: ReturnType<typeof transcriptStatistics>;
  archiveSummary?: { text: string; asOf: string | null };
}

/** Recent earnings-call transcripts for a covered company (newest first), read from the archive. */
export const listEarningsCalls = createServerFn({ method: "POST" })
  .middleware([requireAppAccess])
  .inputValidator((d: unknown) => z.object({ ticker: z.string().min(1).max(8) }).parse(d))
  .handler(async ({ data }): Promise<{ calls: TranscriptRef[]; error?: string }> => {
    const co = coverageOf(data.ticker);
    if (!co) return { calls: [], error: "Not a covered company" };
    const { listCalls } = await import("@/lib/transcripts.server");
    return listCalls(co);
  });

/** Full transcript, parsed into speaker turns. Stored speaker turns, keyed to the source document. */
export const getEarningsTranscript = createServerFn({ method: "POST" })
  .middleware([requireAppAccess])
  .inputValidator((d: unknown) => z.object({ ticker: z.string().min(1).max(8), url: z.string().url().max(2048) }).parse(d))
  .handler(async ({ data }): Promise<{ transcript: EarningsTranscript | null; error?: string }> => {
    const co = coverageOf(data.ticker);
    if (!co) return { transcript: null, error: "Not a covered company" };
    const { loadTranscript } = await import("@/lib/transcripts.server");
    return loadTranscript(co, data.url);
  });

/** Speaker turns matching a phrase across every stored call, or one company's. Stored calls only. */
export const searchEarningsCalls = createServerFn({ method: "POST" })
  .middleware([requireAppAccess])
  .inputValidator((d: unknown) =>
    z
      .object({
        q: z.string().min(1).max(400),
        tickers: z.array(z.string().min(1).max(8)).max(25).optional(),
        since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        who: z.enum(SEARCH_WHO).optional(),
        section: z.enum(["prepared", "qa"]).optional(),
        limit: z.number().int().min(1).max(SEARCH_MAX).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<CallSearchResult> => {
    const { searchCalls } = await import("@/lib/transcripts/search.server");
    return searchCalls(data);
  });
