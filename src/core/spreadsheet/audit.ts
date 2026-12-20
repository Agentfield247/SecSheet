import type { AnsweredQuestion } from "../types.ts";
import { suggestionOriginLine } from "../types.ts";

export function buildAuditTrail(
  answered: AnsweredQuestion[],
  meta: { questionnaire: string; provider: string; sources: string[] },
): string {
  const high = answered.filter((a) => a.result.confidence === "high" && !a.result.needs_human_review);
  const medium = answered.filter((a) => a.result.confidence === "medium" && !a.result.needs_human_review);
  const flagged = answered.filter((a) => a.result.needs_human_review);
  const aiAnswered = answered.filter((a) => a.result.answered_by === "ai");
  const suggestions = answered.filter((a) => a.result.suggestion);
  const lines: string[] = [
    `# SecSheet audit trail`,
    ``,
    `- Questionnaire: \`${meta.questionnaire}\``,
    `- Generated: ${new Date().toISOString()}`,
    `- Answer engine: ${meta.provider} (local evidence only; nothing was uploaded by SecSheet itself)`,
    `- Source documents: ${meta.sources.join(", ") || "(none)"}`,
    ``,
    `## Summary`,
    ``,
    `| | Count |`,
    `| --- | ---: |`,
    `| Questions found | ${answered.length} |`,
    `| Answered with high confidence | ${high.length} |`,
    `| Answered with medium confidence | ${medium.length} |`,
    `| Flagged for human review (amber) | ${flagged.length} |`,
    `| AI-answered (flagged for your check) | ${aiAnswered.length} |`,
    `| AI suggestions generated (not written into the workbook) | ${suggestions.length} |`,
    ``,
    `## Needs your review before sending`,
    ``,
  ];
  if (!flagged.length) lines.push(`Nothing flagged. Still read the answers once before sending.`, ``);
  for (const a of flagged) {
    lines.push(
      `- **${a.sheet} row ${a.row}** — ${a.text}`,
      `  - Why flagged: ${a.result.review_reason ?? "Low confidence."}`,
    );
    if (a.result.citation) lines.push(`  - Closest evidence: ${a.result.citation} "${a.result.evidence_quote}"`);
    if (a.result.suggestion) {
      const sug = a.result.suggestion;
      lines.push(
        `  - AI SUGGESTION (${sug.provider}, ${sug.kind}) — not from your documents, not written into the workbook: ${sug.text}`,
      );
      if (sug.draft_answer) lines.push(`  - Suggested draft wording (only use if verified true): "${sug.draft_answer}"`);
      lines.push(`  - Verify before using: ${sug.verify_checklist.join("; ")}`);
      lines.push(
        `  - Your decision: ${a.result.suggestion_decision ?? "not decided yet (accept, edit, or reject it in the Review Studio)"}`,
      );
    }
  }
  lines.push(``, `## Every answer and its source`, ``);
  for (const a of answered) {
    lines.push(
      `### ${a.sheet} row ${a.row} — ${a.result.needs_human_review ? "REVIEW NEEDED" : a.result.confidence.toUpperCase()} — ${a.result.answered_by === "ai" ? `AI-ANSWERED (${a.result.ai_provider ?? "ai"}) — please check before sending` : "evidence"}`,
      ``,
      `**Question:** ${a.text}`,
      ``,
      `**Answer:** ${a.result.answer || "(left blank for you)"}`,
      ``,
    );
    if (a.result.citation)
      lines.push(`**Source:** ${a.result.citation}`, ``, `> ${a.result.evidence_quote}`, ``);
    const origin = suggestionOriginLine(a.result);
    if (origin) lines.push(`**Origin:** ${origin}`, ``);
    else if (a.result.suggestion)
      lines.push(
        `**AI suggestion (${a.result.suggestion.provider}, ${a.result.suggestion.kind}):** ${a.result.suggestion.text}`,
        ``,
        `**Suggestion decision:** ${a.result.suggestion_decision ?? "not decided — not written into the workbook"}`,
        ``,
      );
  }
  return lines.join("\n");
}
