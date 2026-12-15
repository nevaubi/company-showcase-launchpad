// Calls kept in the call tables (call_documents, call_passages): one row per call with where it came
// from, and its speaker turns. Pure: the server reader, the vendor import script and tests share it.
// A vendor call is always shown under the vendor's name, never as the company's own publication.
import type { EarningsTranscript } from "../transcripts.functions";
import type { SpeakerKind, TranscriptRef, TranscriptSpeaker } from "./parse";

export type StoredSourceKind = "issuer" | "published" | "vendor";
export interface StoredDoc {
  call_id: string;
  ticker: string;
  call_date: string | null;
  fiscal_label: string | null;
  fiscal_year: number | null;
  fiscal_quarter: number | null;
  kind: string;
  source_kind: string;
  source_name: string;
  source_url: string;
  version: string;
  title: string;
  words: number;
  turns: number;
  has_qa: boolean;
  built_at?: string;
}
export interface StoredPassage {
  call_id: string;
  seq: number;
  ticker: string;
  call_date: string | null;
  section: "prepared" | "qa";
  speaker: string;
  speaker_kind: SpeakerKind;
  role: string | null;
  firm: string | null;
  text: string;
  words: number;
}

const KINDS: readonly string[] = ["issuer", "published", "vendor"];
const wordCount = (s: string) => (s.match(/\S+/g) ?? []).length;

/** The list entry of a stored call. Its address is the stored source address, which only resolves through the tables. */
export function storedRef(d: StoredDoc): TranscriptRef | null {
  if (!KINDS.includes(d.source_kind) || !d.source_url || !d.call_date) return null;
  const issuer = d.source_kind === "issuer";
  return {
    url: d.source_url,
    quarter: d.fiscal_label,
    fq: d.fiscal_quarter,
    fy: d.fiscal_year,
    date: d.call_date,
    dateBasis: issuer || d.source_kind === "vendor" ? "event" : "published",
    ...(issuer && (d.kind === "transcript" || d.kind === "remarks") ? { archiveKind: d.kind, contentVersion: d.version } : {}),
    stored: { id: d.call_id, source: d.source_name, kind: d.source_kind as StoredSourceKind },
  };
}

/** The full call from its stored turns; null when the turns are not the complete, ordered set the call row counts. */
export function fromStored(d: StoredDoc, passages: StoredPassage[], name: string): EarningsTranscript | null {
  const ref = storedRef(d);
  if (!ref || !passages.length || passages.length !== d.turns) return null;
  const rows = [...passages].sort((a, b) => a.seq - b.seq);
  const speakers = new Map<string, TranscriptSpeaker>();
  const turns: EarningsTranscript["turns"] = [];
  for (const p of rows) {
    if (p.seq !== turns.length || p.call_id !== d.call_id) return null;
    const sp = speakers.get(p.speaker) ?? { name: p.speaker, role: p.role, firm: p.firm, kind: p.speaker_kind, turns: 0, words: 0 };
    sp.turns++;
    sp.words += p.words;
    speakers.set(p.speaker, sp);
    turns.push({ i: p.seq, speaker: p.speaker, kind: p.speaker_kind, section: p.section, text: p.text, words: p.words });
  }
  const qaStart = turns.findIndex((t) => t.section === "qa");
  return {
    ...ref,
    ticker: d.ticker,
    speakers: [...speakers.values()],
    turns,
    words: turns.reduce((n, t) => n + t.words, 0),
    qaStart: qaStart < 0 ? null : qaStart,
    source: d.source_name,
    fetchedAt: d.source_kind === "vendor" && !Number.isNaN(Date.parse(d.version)) ? d.version : (d.built_at ?? d.version),
    title: d.title || [name, d.fiscal_label || d.call_date, d.kind === "remarks" ? "prepared remarks" : "earnings call"].join(" "),
  };
}

// ---- vendor transcript files (datasets/vendor/fiscal-ai/events__transcript/{T}.json) ----

interface VendorSpeaker { speaker: number; label?: string | null; name?: string | null; role?: string | null; company?: string | null; speakerType?: string | null }
interface VendorParagraph { text?: string; start?: number; speaker?: number }
export interface VendorPage {
  fetchedAt?: string;
  response?: {
    data?: {
      event?: { eventKey?: string; fiscalYear?: number; fiscalQuarter?: number; eventDate?: string };
      speakers?: VendorSpeaker[];
      transcript?: { paragraphs?: VendorParagraph[] };
      sections?: { sectionType?: string; start?: number; end?: number }[];
    };
  };
}

export const VENDOR_SOURCE = "Fiscal.ai";
const vendorKind = (t: string | null | undefined): SpeakerKind =>
  t === "operator" ? "operator" : t === "company_management" ? "management" : t === "analyst" ? "analyst" : "unidentified";

/**
 * One call of a vendor transcript file as a call row and its turns. Consecutive paragraphs of one speaker
 * are one turn (its paragraphs kept); the question section is where the file's own section marks say it starts. Null when the
 * page lacks what a call needs (a dated fiscal quarter, speakers, text): nothing is filled in.
 */
export function vendorCall(ticker: string, name: string, page: VendorPage): { doc: StoredDoc; passages: StoredPassage[] } | null {
  const d = page.response?.data;
  const ev = d?.event;
  const paragraphs = d?.transcript?.paragraphs;
  if (!ev?.eventKey || !/^\d{4}-\d{2}-\d{2}$/.test(ev.eventDate ?? "") || !paragraphs?.length || !d?.speakers?.length || !page.fetchedAt) return null;
  const fy = Number.isInteger(ev.fiscalYear) ? ev.fiscalYear! : null;
  const fq = Number.isInteger(ev.fiscalQuarter) && ev.fiscalQuarter! >= 1 && ev.fiscalQuarter! <= 4 ? ev.fiscalQuarter! : null;
  if (!fy || !fq) return null;
  const who = new Map(d.speakers.map((s) => [s.speaker, s]));
  const qa = (d.sections ?? []).filter((s) => s.sectionType === "qa" && typeof s.start === "number");
  const inQa = (at: number | undefined) => typeof at === "number" && qa.some((s) => at >= s.start! && (typeof s.end !== "number" || at <= s.end));
  const call_id = `vendor:${ticker}:${ev.eventKey}`;
  const passages: StoredPassage[] = [];
  let last: { speaker: number | undefined; section: string } | null = null;
  // Closing remarks after the last question stay in the question section, as in the issuer archive.
  let asked = false;
  for (const p of paragraphs) {
    const text = (p.text ?? "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (inQa(p.start)) asked = true;
    const section = asked ? "qa" : "prepared";
    const prev = passages[passages.length - 1];
    if (prev && last && last.speaker === p.speaker && last.section === section) {
      prev.text += "\n\n" + text;
      prev.words = wordCount(prev.text);
      continue;
    }
    const s = p.speaker === undefined ? undefined : who.get(p.speaker);
    const kind = vendorKind(s?.speakerType);
    passages.push({
      call_id,
      seq: passages.length,
      ticker,
      call_date: ev.eventDate!,
      section,
      speaker: (s?.name || s?.label || "Unidentified speaker").trim(),
      speaker_kind: kind,
      role: kind === "operator" ? null : s?.role?.trim() || null,
      firm: kind === "analyst" ? s?.company?.trim() || null : null,
      text,
      words: wordCount(text),
    });
    last = { speaker: p.speaker, section };
  }
  if (passages.length < 3) return null;
  const label = `Q${fq} ${fy}`;
  return {
    doc: {
      call_id,
      ticker,
      call_date: ev.eventDate!,
      fiscal_label: label,
      fiscal_year: fy,
      fiscal_quarter: fq,
      kind: "transcript",
      source_kind: "vendor",
      source_name: VENDOR_SOURCE,
      source_url: `vendor-call://fiscal-ai/${ticker}/${ev.eventKey}`,
      version: page.fetchedAt,
      title: `${name} ${label} earnings call`,
      words: passages.reduce((n, p) => n + p.words, 0),
      turns: passages.length,
      has_qa: passages.some((p) => p.section === "qa"),
    },
    passages,
  };
}
