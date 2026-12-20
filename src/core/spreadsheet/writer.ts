import ExcelJS from "exceljs";
import type { AnsweredQuestion } from "../types.ts";
import { aiFlagPrefix, suggestionOriginLine } from "../types.ts";

/**
 * Surgical workbook writer. Answers go into the exact target cells of the
 * original workbook; styles, formulas, merged cells, tabs, and data
 * validations are left untouched. Review-needed cells get a soft amber fill
 * (#FEF3C7) plus an Excel note saying what a person must verify.
 */

export const AMBER = "FEF3C7";

export function applyAnswers(wb: ExcelJS.Workbook, answered: AnsweredQuestion[]): void {
  for (const item of answered) {
    const ws = wb.getWorksheet(item.sheet);
    if (!ws) continue;
    const { result } = item;
    const answerCell = ws.getCell(item.row, item.answerCol);
    const aiPrefix = aiFlagPrefix(result);
    // An AI suggestion is NEVER written here automatically. Only a person
    // accepting/editing it in the studio (suggestion_decision) puts text in
    // the answer cell, with the origin recorded in comments/note. A value
    // the dropdown would reject is never written either.
    const invalidDropdown =
      !!item.allowedValues?.length &&
      !!result.answer.trim() &&
      !item.allowedValues.includes(result.answer);
    const answerValue = invalidDropdown ? "" : result.answer;
    const originLine = answerValue.trim() ? suggestionOriginLine(result) : "";
    const needsReview = invalidDropdown || (result.needs_human_review && !answerValue.trim());
    const noteText = needsReview
      ? `SecSheet: needs human review. ${invalidDropdown ? "The chosen answer is not one of the allowed dropdown values." : (result.review_reason ?? "Check the evidence before sending.")}${aiPrefix ? ` ${aiPrefix}` : ""}`
      : originLine
        ? `SecSheet: ${originLine} Source: ${result.citation}\n"${result.evidence_quote}"`
        : aiPrefix
          ? `SecSheet: ${aiPrefix} Source: ${result.citation}\n"${result.evidence_quote}"`
          : `SecSheet source: ${result.citation}\n"${result.evidence_quote}"`;

    const citationLine = [result.citation, result.evidence_quote ? `"${result.evidence_quote}"` : ""]
      .filter(Boolean)
      .join(" ");

    if (item.commentsCol) {
      answerCell.value = answerValue || null;
      const commentsCell = ws.getCell(item.row, item.commentsCol);
      const existing = typeof commentsCell.value === "string" ? commentsCell.value.trim() : "";
      const body = needsReview
        ? `NEEDS HUMAN REVIEW: ${invalidDropdown ? "Choose one of the allowed dropdown values." : (result.review_reason ?? "")} ${aiPrefix} ${citationLine}`.trim()
        : [originLine, aiPrefix, citationLine].filter(Boolean).join(" ");
      commentsCell.value = existing ? `${existing}\n${body}` : body;
      commentsCell.alignment = { ...commentsCell.alignment, wrapText: true, vertical: "top" };
    } else if (item.allowedValues?.length) {
      // Dropdown cell with nowhere else to put the citation: keep the value
      // valid and put the citation in the cell note.
      answerCell.value = answerValue || null;
    } else {
      const tail = [originLine, aiPrefix, citationLine].filter(Boolean).join(" ");
      answerCell.value = tail
        ? `${answerValue}\n${tail}`.trim()
        : answerValue || null;
      answerCell.alignment = { ...answerCell.alignment, wrapText: true, vertical: "top" };
    }

    if (needsReview) {
      answerCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: `FF${AMBER}` },
      };
    }
    (answerCell as any).note = {
      texts: [{ text: noteText }],
      margins: { insetmode: "auto" },
    };
  }
}

export async function writeWorkbook(wb: ExcelJS.Workbook, outFile: string): Promise<void> {
  await wb.xlsx.writeFile(outFile);
}

export async function workbookToBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf as ArrayBuffer);
}
