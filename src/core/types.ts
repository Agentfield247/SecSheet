export interface Chunk {
  id: string;
  source: string; // filename only, e.g. SOC2_Report_2026.pdf
  page?: number; // exact PDF page (1-based)
  section?: string; // heading text when known
  text: string;
}

export interface ScoredChunk extends Chunk {
  score: number; // hybrid BM25 + TF-IDF, higher is better
  overlap: number; // fraction of question content terms present in chunk
}

export type Confidence = "high" | "medium" | "low";

export type SuggestionKind = "no-evidence" | "future-plans" | "legal" | "ambiguous";

/**
 * An AI suggestion for a flagged (needs-human-review) question. It is
 * guidance only — conditional wording, options, and a verify checklist —
 * never a factual claim about the company, and it is NEVER written into
 * the workbook/CSV automatically. It enters the workbook only if a person
 * explicitly accepts/edits it in the studio after ticking "I verified
 * this is true" (recorded in suggestion_decision).
 */
export interface AiSuggestion {
  text: string; // plain-English guidance, capped
  draft_answer?: string; // conditional draft wording the user may accept/edit
  kind: SuggestionKind;
  provider: string;
  verify_checklist: string[];
}

export interface Answer {
  answer: string;
  confidence: Confidence;
  citation: string;
  evidence_quote: string;
  needs_human_review: boolean;
  review_reason?: string;
  // Why this was flagged, when needs_human_review — drives suggestion kind.
  flag_kind?: SuggestionKind;
  // Who produced this answer: "evidence" = deterministic extractive engine
  // (quote copied from your documents); "ai" = a model wrote it, so it is
  // flagged AI-ANSWERED everywhere for a human check before sending.
  answered_by: "evidence" | "ai";
  ai_provider?: string; // set only when answered_by === "ai"
  // AI suggestion for flagged questions (provider enabled only). The answer
  // stays blank until a person accepts/edits the suggestion in the studio.
  suggestion?: AiSuggestion;
  suggestion_decision?: "accepted" | "edited" | "rejected";
}

export interface Question {
  id: string; // sheet!row
  sheet: string;
  row: number; // 1-based
  questionCol: number; // 1-based
  answerCol: number;
  commentsCol?: number;
  text: string;
  allowedValues?: string[]; // dropdown validation values, when present
}

export interface AnsweredQuestion extends Question {
  result: Answer;
}

/** Visible flag for model-written answers; "" for evidence answers. */
export function aiFlagPrefix(a: Pick<Answer, "answered_by" | "ai_provider">): string {
  return a.answered_by === "ai"
    ? `AI-ANSWERED (${a.ai_provider ?? "ai"}) — please check before sending:`
    : "";
}

/**
 * Origin record written only when a person accepted/edited an AI suggestion
 * (after verifying it). Undecided/rejected suggestions produce no workbook
 * text at all.
 */
export function suggestionOriginLine(
  a: Pick<Answer, "suggestion" | "suggestion_decision">,
): string {
  if (!a.suggestion || (a.suggestion_decision !== "accepted" && a.suggestion_decision !== "edited")) {
    return "";
  }
  return `Began as an AI suggestion (${a.suggestion.provider}, ${a.suggestion.kind}), ${a.suggestion_decision} and verified by the user before export.`;
}

export function formatCitation(c: Pick<Chunk, "source" | "page" | "section">): string {
  const parts = [c.source];
  if (c.page) parts.push(`p. ${c.page}`);
  if (c.section) parts.push(`— ${c.section}`);
  return `[${parts.join(", ").replace(", —", " —")}]`;
}
