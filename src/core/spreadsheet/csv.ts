import type { AnsweredQuestion, Question } from "../types.ts";
import { aiFlagPrefix, suggestionOriginLine } from "../types.ts";

/** Minimal RFC 4180 CSV parse/serialize with the same column detection. */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
    } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function toCsv(rows: string[][]): string {
  return rows
    .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(","))
    .join("\n") + "\n";
}

export function detectCsvQuestions(rows: string[][]): Question[] {
  let header = -1, q = -1, a = -1, c = -1;
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    rows[r].forEach((cell, i) => {
      if (q < 0 && /\b(question|control|requirement)\b/i.test(cell)) q = i;
      else if (a < 0 && /\b(answer|response)\b/i.test(cell)) a = i;
      else if (c < 0 && /\b(comments?|notes?|evidence)\b/i.test(cell)) c = i;
    });
    if (q >= 0 && a >= 0) { header = r; break; }
    q = a = c = -1;
  }
  if (header < 0) return [];
  const out: Question[] = [];
  for (let r = header + 1; r < rows.length; r++) {
    const text = (rows[r][q] ?? "").trim();
    if (text.length < 12) continue;
    out.push({
      id: `CSV!${r + 1}`,
      sheet: "CSV",
      row: r + 1,
      questionCol: q + 1,
      answerCol: a + 1,
      commentsCol: c >= 0 ? c + 1 : undefined,
      text,
    });
  }
  return out;
}

export function applyCsvAnswers(rows: string[][], answered: AnsweredQuestion[]): string[][] {
  const out = rows.map((r) => [...r]);
  for (const item of answered) {
    const r = item.row - 1;
    while (out[r].length < Math.max(item.answerCol, item.commentsCol ?? 0)) out[r].push("");
    // Suggestions never enter the CSV automatically; only an accepted/
    // edited suggestion (verified by the user) is written, with its origin.
    const invalidDropdown =
      !!item.allowedValues?.length &&
      !!item.result.answer.trim() &&
      !item.allowedValues.includes(item.result.answer);
    const answerValue = invalidDropdown ? "" : item.result.answer;
    const needsReview = invalidDropdown || (item.result.needs_human_review && !answerValue.trim());
    const originLine = answerValue.trim() ? suggestionOriginLine(item.result) : "";
    out[r][item.answerCol - 1] = answerValue;
    const aiPrefix = aiFlagPrefix(item.result);
    const line = needsReview
      ? `NEEDS HUMAN REVIEW: ${invalidDropdown ? "Choose one of the allowed dropdown values." : (item.result.review_reason ?? "")} ${aiPrefix} ${item.result.citation}`.trim()
      : `${originLine} ${aiPrefix} ${item.result.citation} "${item.result.evidence_quote}"`.trim();
    if (item.commentsCol) out[r][item.commentsCol - 1] = line;
    else out[r][item.answerCol - 1] = `${answerValue}\n${line}`.trim();
  }
  return out;
}
