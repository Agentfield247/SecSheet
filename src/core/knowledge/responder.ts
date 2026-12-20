import type { AiSuggestion, Answer, ScoredChunk, SuggestionKind } from "../types.ts";
import { formatCitation } from "../types.ts";
import { tokenize } from "./retriever.ts";

/**
 * Strict anti-hallucination responder.
 *
 * Default mode is deterministic and extractive: answers are built only from
 * retrieved local evidence, with a verbatim quote and an exact citation.
 * Missing, ambiguous, future-roadmap, or legal/indemnity questions are
 * flagged for human review instead of being invented.
 *
 * Optional providers (Ollama local, or BYOK OpenAI / Anthropic / Groq /
 * Gemini) receive ONLY the retrieved chunks and must return structured JSON,
 * which is validated; garbage output is discarded and replaced with a
 * human-review flag, never shown raw. Hybrid routing: high-confidence
 * Yes/No answers stay evidence-only (no model call); AI is used only for
 * medium-confidence or descriptive answers, and those are always flagged
 * AI-ANSWERED (answered_by: "ai") so a person checks them before sending.
 *
 * Flagged questions (legal/roadmap, no evidence, ambiguity, discarded
 * model output) may additionally carry an AI *suggestion* when a provider
 * is enabled: conditional guidance + a verify checklist, attached beside
 * the blank answer. Suggestions never enter the workbook automatically;
 * only a person accepting/editing one in the studio (after verifying it)
 * puts text into the answer cell, with the origin recorded.
 */

export type ProviderName = "mock" | "ollama" | "openai" | "anthropic" | "groq" | "gemini";

export interface ResponderOptions {
  provider?: ProviderName;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

const LEGAL =
  /\b(indemnif\w*|liability|unlimited|warrant\w*|guarantee\w*|legal(?:ly)? bound|contractual(?:ly)? commit|penalt\w*|liquidated damages)\b/i;
const FUTURE =
  /\b(roadmap|future|planned|plan to|intend|will you|by 20\d\d)\b/i;
const RISKY = new RegExp(`${LEGAL.source}|${FUTURE.source}`, "i");

/** Which suggestion kind a flagged question gets. Legal wins over future. */
export function classifyFlag(question: string): SuggestionKind {
  if (LEGAL.test(question)) return "legal";
  if (FUTURE.test(question)) return "future-plans";
  return "no-evidence";
}

const NEGATIVE =
  /\b(does not|do not|did not|is not|are not|was not|were not|never|no longer|not currently|without|none|no)\b/i;

const IRREGULAR: Record<string, string> = {
  sold: "sell", used: "use", using: "use", stored: "store", storing: "store",
  trained: "train", training: "train", shared: "share", operated: "operate",
};

function norm(word: string): string {
  const w = word.toLowerCase().replace(/[^a-z0-9-]/g, "");
  return IRREGULAR[w] ?? tokenize(w)[0] ?? w;
}

/** Words a text explicitly negates, e.g. "not sold" -> {"sell"}. */
function negatedTargets(text: string): Set<string> {
  const out = new Set<string>();
  const re = /\b(?:does|do|did|is|are|was|were|has|have)?\s*(?:not|never|no|none|without)\s+(?:currently\s+|longer\s+)?([a-z][a-z-]*)/gi;
  for (const m of text.matchAll(re)) out.add(norm(m[1]));
  return out;
}

/**
 * Polarity of evidence relative to the question. A negation only flips the
 * answer when it negates something the question actually asks about
 * ("data is not sold" -> No to "do you sell data?"), and a question that
 * itself asks about a negation ("never stored in plaintext?") is confirmed,
 * not contradicted, by matching negative evidence. Incidental negations
 * ("unqualified opinion with no exceptions") do not flip a Yes.
 */
function evidenceIsNegative(question: string, quote: string): boolean {
  const qTerms = new Set(tokenize(question).map((t) => IRREGULAR[t] ?? t));
  const qNegated = negatedTargets(question);
  const eNegated = negatedTargets(quote);
  for (const t of eNegated) if (qNegated.has(t)) return false; // confirms the asked negation
  for (const t of eNegated) if (qTerms.has(t)) return true;
  return false;
}

function sentences(text: string): string[] {
  // Protect decimals / version numbers (TLS 1.2, SAML 2.0) from splitting.
  const safe = text.replace(/(\d)\.(\d)/g, "$1\u0001$2");
  return (safe.match(/[^.!?]+[.!?]+["']?/g) ?? [safe])
    .map((s) => s.replace(/\u0001/g, ".").trim())
    .filter(Boolean);
}

function bestSentence(question: string, chunk: ScoredChunk): string {
  const q = new Set(tokenize(question));
  let best = "";
  let bestScore = -1;
  for (const s of sentences(chunk.text)) {
    const terms = tokenize(s);
    const hits = terms.filter((t) => q.has(t)).length;
    const score = hits / Math.max(1, Math.sqrt(terms.length));
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best || chunk.text.slice(0, 280);
}

function isYesNo(question: string, allowed?: string[]): boolean {
  if (allowed?.some((v) => /^yes$/i.test(v)) && allowed.some((v) => /^no$/i.test(v))) return true;
  return /^(do|does|did|is|are|was|were|has|have|can|could|will|would)\b/i.test(question.trim());
}

function pickAllowed(allowed: string[] | undefined, wanted: string): string {
  if (!allowed?.length) return wanted;
  const hit = allowed.find((v) => v.toLowerCase() === wanted.toLowerCase());
  return hit ?? wanted;
}

function reviewAnswer(
  reason: string,
  allowed?: string[],
  top?: ScoredChunk,
  quote = "",
  flagKind: SuggestionKind = "no-evidence",
): Answer {
  return {
    // Never invent an answer: blank + amber flag + explanation in the comment.
    answer: "",
    confidence: "low",
    citation: top ? formatCitation(top) : "",
    evidence_quote: quote,
    needs_human_review: true,
    review_reason: reason,
    flag_kind: flagKind,
    answered_by: "evidence",
  };
}

export function answerFromEvidence(
  question: string,
  chunks: ScoredChunk[],
  allowedValues?: string[],
): Answer {
  const top = chunks[0];

  if (RISKY.test(question)) {
    return reviewAnswer(
      "This asks about future plans or legal commitments. Only a person can answer it — SecSheet will not invent a commitment.",
      allowedValues,
      top && top.score >= 0.18 ? top : undefined,
      top && top.score >= 0.18 ? bestSentence(question, top) : "",
      classifyFlag(question),
    );
  }

  if (!top || top.score < 0.16 || top.overlap < 0.3) {
    return reviewAnswer(
      "No matching evidence was found in your documents. Add the policy that covers this, or answer it yourself.",
      allowedValues,
    );
  }

  // Distinctive-term guard: if the question hinges on concepts that appear
  // nowhere in the retrieved evidence (e.g. "post-quantum cryptography"),
  // a merely topical match must not become a confident Yes.
  const evidenceTerms = new Set(chunks.flatMap((c) => tokenize(c.text)));
  const qTerms = [...new Set(tokenize(question))];
  const absent = qTerms.filter((t) => t.length >= 5 && !evidenceTerms.has(t));
  if (absent.length >= 2 && absent.length / Math.max(1, qTerms.length) >= 0.3) {
    return reviewAnswer(
      `Your documents do not mention ${absent.slice(0, 3).join(", ")}, so SecSheet cannot answer this from evidence.`,
      allowedValues,
    );
  }

  const quote = bestSentence(question, top);
  const strong = top.score >= 0.34 && top.overlap >= 0.55;
  const confidence = strong ? "high" : "medium";

  // Ambiguity guard: two near-tied chunks disagreeing on yes/no polarity.
  const second = chunks[1];
  if (
    second &&
    Math.abs(second.score - top.score) < 0.03 &&
    evidenceIsNegative(question, quote) !== evidenceIsNegative(question, bestSentence(question, second)) &&
    isYesNo(question, allowedValues)
  ) {
    return reviewAnswer(
      "Your documents seem to say two different things about this. A person needs to check which one is current.",
      allowedValues,
      top,
      quote,
      "ambiguous",
    );
  }

  if (isYesNo(question, allowedValues)) {
    const negative = evidenceIsNegative(question, quote);
    // "N/A" only when evidence explicitly says the control does not apply.
    const na = /\b(not applicable|does not apply|n\/a)\b/i.test(quote);
    const wanted = na ? "N/A" : negative ? "No" : "Yes";
    const answer = allowedValues?.length
      ? pickAllowed(allowedValues, wanted)
      : `${wanted}. ${quote}`;
    return {
      answer,
      confidence,
      citation: formatCitation(top),
      evidence_quote: quote,
      needs_human_review: false,
      answered_by: "evidence",
    };
  }

  // Descriptive answer: 1–3 extractive sentences, nothing invented.
  const qSet = new Set(tokenize(question));
  const extra = sentences(top.text)
    .filter((s) => s !== quote && tokenize(s).some((t) => qSet.has(t)))
    .slice(0, 1);
  const answer = [quote, ...extra].join(" ").slice(0, 600);
  return {
    answer: allowedValues?.length ? pickAllowed(allowedValues, answer) : answer,
    confidence,
    citation: formatCitation(top),
    evidence_quote: quote,
    needs_human_review: false,
    answered_by: "evidence",
  };
}

/* ---------------- Optional LLM providers (BYOK / local Ollama) ---------------- */

const SYSTEM = `You answer buyer security questionnaire questions using ONLY the evidence chunks provided.
Return ONLY JSON: {"answer": string, "confidence": "high"|"medium"|"low", "citation": string, "evidence_quote": string, "needs_human_review": boolean}
Rules: never invent a control that is not in the evidence. If evidence is missing, ambiguous, or the question asks about future roadmap or legal indemnities, set needs_human_review true, confidence "low", and answer "".
evidence_quote must be copied verbatim from the evidence. citation must name the source file and page/section exactly as given.`;

function promptFor(question: string, chunks: ScoredChunk[], allowed?: string[]): string {
  const evidence = chunks
    .map((c, i) => `[${i + 1}] ${formatCitation(c)}\n${c.text}`)
    .join("\n\n");
  return `Question: ${question}\n${allowed?.length ? `Allowed answer values (pick exactly one): ${allowed.join(", ")}\n` : ""}\nEvidence:\n${evidence || "(none)"}`;
}

export function parseModelJson(raw: string): Answer | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]) as Record<string, unknown>;
    if (typeof obj.answer !== "string") return null;
    const confidence = ["high", "medium", "low"].includes(String(obj.confidence))
      ? (obj.confidence as Answer["confidence"])
      : "low";
    return {
      answer: obj.answer.slice(0, 1000),
      confidence,
      citation: typeof obj.citation === "string" ? obj.citation : "",
      evidence_quote: typeof obj.evidence_quote === "string" ? obj.evidence_quote.slice(0, 500) : "",
      needs_human_review: obj.needs_human_review === true || confidence === "low",
      review_reason:
        obj.needs_human_review === true ? "Flagged by the model as needing a person to check." : undefined,
      // Provisional: answerQuestion upgrades this to "ai" (+ provider) only
      // when the model's answer is actually used.
      answered_by: "evidence",
    };
  } catch {
    return null;
  }
}

async function callProvider(
  opts: Required<Pick<ResponderOptions, "provider">> & ResponderOptions,
  prompt: string,
  system: string = SYSTEM,
): Promise<string> {
  const doFetch = opts.fetchFn ?? fetch;
  const json = async (url: string, init: RequestInit): Promise<any> => {
    const res = await doFetch(url, init);
    if (!res.ok) throw new Error(`Provider returned HTTP ${res.status}`);
    return res.json();
  };
  const headers = (extra: Record<string, string> = {}) => ({
    "content-type": "application/json",
    ...extra,
  });

  switch (opts.provider) {
    case "ollama": {
      const base = opts.baseUrl ?? process.env.OLLAMA_BASE_URL ?? "http://localhost:11434";
      const data = await json(`${base}/api/chat`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          model: opts.model ?? process.env.SECSHEET_OLLAMA_MODEL ?? "llama3.1",
          stream: false,
          format: "json",
          messages: [
            { role: "system", content: system },
            { role: "user", content: prompt },
          ],
        }),
      });
      return data.message?.content ?? "";
    }
    case "anthropic": {
      const data = await json("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: headers({
          "x-api-key": opts.apiKey ?? process.env.ANTHROPIC_API_KEY ?? "",
          "anthropic-version": "2023-06-01",
        }),
        body: JSON.stringify({
          model: opts.model ?? process.env.SECSHEET_MODEL ?? "claude-sonnet-4-5",
          max_tokens: 700,
          system,
          messages: [{ role: "user", content: prompt }],
        }),
      });
      return data.content?.[0]?.text ?? "";
    }
    case "gemini": {
      const model = opts.model ?? process.env.SECSHEET_MODEL ?? "gemini-2.0-flash";
      const key = opts.apiKey ?? process.env.GEMINI_API_KEY ?? "";
      const data = await json(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: headers({ "x-goog-api-key": key }),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        },
      );
      return data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    }
    default: {
      // openai | groq — OpenAI-compatible chat completions
      const isGroq = opts.provider === "groq";
      const base =
        opts.baseUrl ??
        (isGroq ? "https://api.groq.com/openai/v1" : "https://api.openai.com/v1");
      const data = await json(`${base}/chat/completions`, {
        method: "POST",
        headers: headers({
          authorization: `Bearer ${opts.apiKey ?? process.env[isGroq ? "GROQ_API_KEY" : "OPENAI_API_KEY"] ?? ""}`,
        }),
        body: JSON.stringify({
          model:
            opts.model ??
            process.env.SECSHEET_MODEL ??
            (isGroq ? "llama-3.3-70b-versatile" : "gpt-4o-mini"),
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: system },
            { role: "user", content: prompt },
          ],
        }),
      });
      return data.choices?.[0]?.message?.content ?? "";
    }
  }
}

/* ---------------- AI suggestions for flagged questions ----------------
 * A suggestion is guidance beside the blank answer, never an answer.
 * The model must not assert company facts, dates, certifications, or
 * legal acceptance; output is validated and garbage is discarded,
 * leaving the plain human-review flag exactly as in mock mode.
 */

const SUGGESTION_SYSTEM = `You help a founder respond to a buyer security questionnaire question that their documents could not answer. You write a SUGGESTION for a human to accept, edit, or reject — you never answer on the company's behalf.
Return ONLY JSON: {"text": string, "draft_answer": string, "verify_checklist": string[]}
Hard rules:
- Never assert facts about the company (controls, certifications, dates, customers). Use conditional wording: "If you do X, a typical answer is..." and "only use this if it is true".
- Never invent a date or promise a future delivery. Never accept legal liability, indemnities, warranties, or penalties on the company's behalf.
- draft_answer is conditional draft wording the human may use ONLY after verifying it is true; for dropdown questions it may be a suggested value plus wording.
- verify_checklist: 2-5 short, concrete things the human must check before using the draft.
- Plain English. text at most 900 characters.`;

const SUGGESTION_KIND_GUIDANCE: Record<SuggestionKind, string> = {
  "no-evidence":
    "The documents do not cover this. Say what is missing, give conditional typical wording (only if true), and say what policy/evidence would prove it.",
  "future-plans":
    "This asks about future plans. Draft the honest options (commit / do not commit / on the roadmap with no date promised) and explain what each wording commits the company to. Do not invent any date.",
  legal:
    "This is a legal commitment question. Explain in plain English what the buyer is asking, what a typical startup position is, and suggest non-committal reply wording (e.g. liability governed by the MSA). You must include the sentence: This is not legal advice — get a lawyer before agreeing to anything here.",
  ambiguous:
    "The documents seem to conflict or the evidence is unclear. Explain the conflict and suggest which document to trust or check, and what to confirm.",
};

export function parseSuggestionJson(
  raw: string,
  kind: SuggestionKind,
  provider: string,
  question = "",
): AiSuggestion | null {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]) as Record<string, unknown>;
    if (typeof obj.text !== "string" || obj.text.trim().length < 20) return null;
    if (!Array.isArray(obj.verify_checklist)) return null;
    const checklist = obj.verify_checklist
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .map((x) => x.trim().slice(0, 200))
      .slice(0, 6);
    if (!checklist.length) return null;
    let text = obj.text.trim().slice(0, 1200);
    const draft =
      typeof obj.draft_answer === "string" && obj.draft_answer.trim()
        ? obj.draft_answer.trim().slice(0, 600)
        : undefined;
    // Guardrail: a suggestion must not assert a commitment on the
    // company's behalf, in either the guidance or the draft wording.
    const assertion =
      /\bwe (accept|agree to|commit to|guarantee|indemnify|warrant)\b|\bwill (achieve|support|be certified|complete) by 20\d\d/i;
    if (assertion.test(text) || (draft && assertion.test(draft))) return null;
    // Guardrail: no invented years — any year mentioned must come from
    // the question itself.
    const questionYears = new Set(question.match(/20\d\d/g) ?? []);
    const mentionedYears = `${text} ${draft ?? ""}`.match(/20\d\d/g) ?? [];
    if (mentionedYears.some((y) => !questionYears.has(y))) return null;
    if (kind === "legal" && !/not legal advice/i.test(text)) {
      text += " This is not legal advice — get a lawyer before agreeing to anything here.";
    }
    return { text, draft_answer: draft, kind, provider, verify_checklist: checklist };
  } catch {
    return null;
  }
}

async function attachSuggestion(
  flagged: Answer,
  question: string,
  chunks: ScoredChunk[],
  allowedValues: string[] | undefined,
  opts: Required<Pick<ResponderOptions, "provider">> & ResponderOptions,
): Promise<Answer> {
  const kind: SuggestionKind =
    flagged.flag_kind ??
    (classifyFlag(question) !== "no-evidence"
      ? classifyFlag(question)
      : chunks[0] && chunks[0].score >= 0.16
        ? "ambiguous"
        : "no-evidence");
  try {
    const evidence = chunks
      .map((c, i) => `[${i + 1}] ${formatCitation(c)}\n${c.text}`)
      .join("\n\n");
    const prompt = [
      `Question: ${question}`,
      allowedValues?.length ? `Allowed answer values: ${allowedValues.join(", ")}` : "",
      `Why it was flagged: ${flagged.review_reason ?? "Needs human review."}`,
      `Suggestion type: ${kind}. ${SUGGESTION_KIND_GUIDANCE[kind]}`,
      `Closest evidence from the documents (may be incomplete or conflicting):\n${evidence || "(none)"}`,
    ]
      .filter(Boolean)
      .join("\n\n");
    const raw = await callProvider(opts, prompt, SUGGESTION_SYSTEM);
    const suggestion = parseSuggestionJson(raw, kind, opts.provider, question);
    // Garbage or guardrail-violating output is discarded: the plain
    // human-review flag remains, exactly as in mock mode.
    return suggestion ? { ...flagged, flag_kind: kind, suggestion } : flagged;
  } catch {
    return flagged; // suggestion failure never breaks the flag itself
  }
}

export function providerFromEnv(): ResponderOptions {
  const p = (process.env.SECSHEET_PROVIDER ?? "mock").toLowerCase() as ProviderName;
  const valid: ProviderName[] = ["mock", "ollama", "openai", "anthropic", "groq", "gemini"];
  return {
    provider: valid.includes(p) ? p : "mock",
    baseUrl: process.env.SECSHEET_BASE_URL || undefined,
  };
}

export async function answerQuestion(
  question: string,
  chunks: ScoredChunk[],
  allowedValues?: string[],
  opts: ResponderOptions = {},
): Promise<Answer> {
  const provider = opts.provider ?? "mock";
  // Deterministic guards run first even with an LLM: risky or evidence-free
  // questions never get an invented answer. With a provider enabled they
  // may carry an AI suggestion beside the blank answer instead.
  const guarded = answerFromEvidence(question, chunks, allowedValues);
  if (provider === "mock") return guarded;
  const withProvider = { ...opts, provider };
  if (guarded.needs_human_review) {
    return attachSuggestion(guarded, question, chunks, allowedValues, withProvider);
  }
  // Hybrid routing: a high-confidence Yes/No answer with strong proof does
  // not need AI — keep the exact evidence answer and do not call the model.
  // AI helps only where wording/judgement matters: medium-confidence
  // answers and descriptive/free-text answers. Those are flagged
  // AI-ANSWERED (answered_by: "ai") everywhere they appear.
  const descriptive = !isYesNo(question, allowedValues);
  if (guarded.confidence === "high" && !descriptive) return guarded;
  try {
    const raw = await callProvider(
      withProvider,
      promptFor(question, chunks, allowedValues),
    );
    const parsed = parseModelJson(raw);
    if (!parsed) {
      return attachSuggestion(
        reviewAnswer(
          "The AI returned an unreadable answer, so it was discarded. A person needs to answer this one.",
          allowedValues,
          chunks[0],
          "",
          "ambiguous",
        ),
        question, chunks, allowedValues, withProvider,
      );
    }
    if (allowedValues?.length && parsed.answer && !allowedValues.includes(parsed.answer)) {
      return attachSuggestion(
        reviewAnswer(
          `The AI suggested "${parsed.answer}", which is not one of the allowed dropdown values. A person needs to choose.`,
          allowedValues,
          chunks[0],
          parsed.evidence_quote,
          "ambiguous",
        ),
        question, chunks, allowedValues, withProvider,
      );
    }
    // Citation/quote must be grounded in retrieved evidence, not invented.
    if (!parsed.citation) parsed.citation = guarded.citation;
    if (!parsed.evidence_quote) parsed.evidence_quote = guarded.evidence_quote;
    if (parsed.needs_human_review) {
      // The model itself flagged this: keep the blank answer, attach a
      // suggestion for the human instead of an AI answer.
      return attachSuggestion(
        { ...parsed, answer: "", confidence: "low", answered_by: "evidence" },
        question, chunks, allowedValues, withProvider,
      );
    }
    // The model actually produced this answer: flag it as AI-answered.
    if (parsed.answer.trim()) {
      parsed.answered_by = "ai";
      parsed.ai_provider = provider;
    }
    return parsed;
  } catch {
    // Provider unreachable: no suggestion attempt either (it would fail
    // the same way) — plain human-review flag, as in mock mode.
    return reviewAnswer(
      "The AI provider could not be reached, so no answer was generated. Check the provider setting or answer this yourself.",
      allowedValues,
      chunks[0],
      "",
      "ambiguous",
    );
  }
}
