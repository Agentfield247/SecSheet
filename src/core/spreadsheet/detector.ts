import ExcelJS from "exceljs";
import JSZip from "jszip";
import { promises as fs } from "node:fs";
import type { Question } from "../types.ts";

/**
 * Smart sheet & column detector for buyer questionnaires (SIG Lite, CAIQ,
 * custom vendor sheets). Finds the header row, question / answer / comments
 * columns, and dropdown validations; skips instruction tabs, merged section
 * headers, and formula or locked answer cells.
 */

const SKIP_SHEET =
  /instruction|cover|readme|summary|dashboard|contents|how to|guidance|evaluation|backend|auto responses|analyst reference|start here|^questions$/i;
const QUESTION_H = /\b(question|control|requirement|item|query)\b/i;
const ANSWER_H = /\b(answer|response|reply|yes\s*\/?\s*no)\b/i;
const COMMENT_H =
  /\b(comments?|notes?|evidence|explanations?|details?|justification|references?|additional information)\b/i;

export function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value as unknown;
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o.text === "string") return o.text.trim();
    if (Array.isArray(o.richText))
      return o.richText.map((r: any) => r.text ?? "").join("").trim();
    if (typeof o.result === "string" || typeof o.result === "number")
      return String(o.result).trim();
  }
  return "";
}

export function dropdownValues(
  cell: ExcelJS.Cell,
  wb?: ExcelJS.Workbook,
): string[] | undefined {
  const dv: any = (cell as any).dataValidation;
  if (!dv || dv.type !== "list" || !Array.isArray(dv.formulae) || !dv.formulae.length)
    return undefined;
  const formula = String(dv.formulae[0]).trim();
  const quoted = formula.match(/^"(.*)"$/s);
  if (quoted) return quoted[1].split(",").map((s) => s.trim()).filter(Boolean);
  // Range-based list, e.g. 'Auto Responses'!$J$3:$J$5 or $J$3:$J$5 (same sheet).
  const range = formula.match(
    /^(?:'([^']+)'|([A-Za-z0-9_ ]+))?!\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/,
  );
  const sameSheet = formula.match(/^\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/);
  if (!wb || (!range && !sameSheet)) return undefined;
  const sheetName = range ? range[1] ?? range[2] : (cell as any).worksheet?.name;
  const ws = sheetName ? wb.getWorksheet(sheetName) : undefined;
  if (!ws) return undefined;
  const [, c1, r1, c2, r2] = range
    ? [null, range[3], range[4], range[5], range[6]]
    : [null, sameSheet![1], sameSheet![2], sameSheet![3], sameSheet![4]];
  const values: string[] = [];
  for (let r = Number(r1); r <= Math.min(Number(r2), Number(r1) + 50); r++) {
    for (let c = colToNum(c1); c <= Math.min(colToNum(c2), colToNum(c1) + 10); c++) {
      const text = cellText(ws.getCell(r, c));
      if (text) values.push(text);
    }
  }
  return values.length ? values : undefined;
}

function colToNum(col: string): number {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}
function numToCol(n: number): string {
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

interface Columns {
  headerRow: number;
  questionCol: number;
  answerCol: number;
  commentsCol?: number;
}

export function detectColumns(ws: ExcelJS.Worksheet): Columns | null {
  const maxRow = Math.min(ws.rowCount, 30);
  const maxCol = Math.min(ws.columnCount || 12, 16);
  let best: (Columns & { score: number }) | null = null;
  for (let r = 1; r <= maxRow; r++) {
    let q = 0, a = 0, c = 0;
    for (let col = 1; col <= maxCol; col++) {
      const text = cellText(ws.getCell(r, col));
      if (!text) continue;
      if (!q && QUESTION_H.test(text) && !ANSWER_H.test(text)) q = col;
      else if (!a && ANSWER_H.test(text)) a = col;
      else if (!c && COMMENT_H.test(text)) c = col;
    }
    if (q && a && q !== a) {
      const score = 2 + (c ? 1 : 0);
      if (!best || score > best.score)
        best = { headerRow: r, questionCol: q, answerCol: a, commentsCol: c || undefined, score };
    } else if (a > 1 && c > a) {
      // HECVAT-style vendor tabs: no "Question" header — columns are
      // [ID | Question (formula) | Answer | Additional Information | ...].
      // Infer the question column as the one left of Answer; rows are then
      // accepted only when their ID resolves in the workbook's Questions
      // sheet (see detectQuestions), so this cannot invent questions.
      const score = 1.5;
      if (!best || score > best.score)
        best = { headerRow: r, questionCol: a - 1, answerCol: a, commentsCol: c, score };
    }
  }
  return best;
}

function isMergedSectionHeader(ws: ExcelJS.Worksheet, row: number, qCol: number): boolean {
  const cell = ws.getCell(row, qCol);
  if (!cell.isMerged) return false;
  // A question cell merged across the answer column is a section banner.
  const master: any = cell.master;
  const range = (ws as any)._merges?.[master?.address];
  if (range?.model) return range.model.right > qCol;
  return master?.address !== cell.address;
}

/** ID -> question text from a reference sheet named "Questions" (HECVAT). */
function questionIdMap(wb: ExcelJS.Workbook): Map<string, string> {
  const map = new Map<string, string>();
  const ws = wb.worksheets.find((w) => /^questions$/i.test(w.name));
  if (!ws) return map;
  const maxRow = Math.min(ws.rowCount, 5000);
  for (let r = 1; r <= maxRow; r++) {
    const id = cellText(ws.getCell(r, 1));
    const text = cellText(ws.getCell(r, 2));
    if (/^[A-Z]{2,6}-\d{1,3}$/.test(id) && text.length >= 8) map.set(id, text);
  }
  return map;
}

export function detectQuestions(wb: ExcelJS.Workbook): Question[] {
  const questions: Question[] = [];
  const idMap = questionIdMap(wb);
  wb.eachSheet((ws) => {
    if (SKIP_SHEET.test(ws.name)) return;
    const cols = detectColumns(ws);
    if (!cols) return;
    const maxRow = Math.min(ws.rowCount, cols.headerRow + 5000);
    let emptyStreak = 0;
    for (let r = cols.headerRow + 1; r <= maxRow; r++) {
      const qCell = ws.getCell(r, cols.questionCol);
      let text = cellText(qCell);
      // HECVAT vendor tabs: question text is a VLOOKUP formula; the ID in
      // the column left of the question resolves via the Questions sheet.
      if (text.length < 12 && idMap.size && cols.questionCol > 1) {
        const id = cellText(ws.getCell(r, cols.questionCol - 1));
        if (idMap.has(id)) text = idMap.get(id)!;
      }
      if (text.length < 12) {
        if (++emptyStreak > 300) break;
        continue;
      }
      emptyStreak = 0;
      if (isMergedSectionHeader(ws, r, cols.questionCol)) continue;
      const aCell = ws.getCell(r, cols.answerCol);
      const aVal: any = aCell.value;
      if (aVal && typeof aVal === "object" && "formula" in aVal) continue; // formula cell
      if ((ws as any).sheetProtection?.sheet && aCell.protection?.locked) continue;
      questions.push({
        id: `${ws.name}!${r}`,
        sheet: ws.name,
        row: r,
        questionCol: cols.questionCol,
        answerCol: cols.answerCol,
        commentsCol: cols.commentsCol,
        text,
        allowedValues: dropdownValues(aCell, wb),
      });
    }
  });
  return questions;
}

/**
 * Some real questionnaires (verified: EDUCAUSE HECVAT 4.1.6, 2026-12-16)
 * carry data-validation ranges and stray formatted rows spanning the whole
 * grid (e.g. sqref="N1:XFD1048576", an empty row at r=1048576). ExcelJS
 * expands those cell-by-cell and effectively hangs (>100s, no result).
 * Before loading, clamp validation ranges and the sheet dimension to the
 * sheet's actual content bounds and drop empty phantom rows. This changes
 * nothing for real cells: ranges still cover every cell that exists.
 */
export async function sanitizeWorkbookBuffer(input: Buffer): Promise<Buffer> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(input);
  } catch {
    return input; // not a zip — let ExcelJS produce the real error
  }
  let changed = false;
  for (const name of Object.keys(zip.files)) {
    if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) continue;
    const file = zip.file(name);
    if (!file) continue;
    let text = await file.async("string");
    const original = text;
    text = text.replace(/<row[^>]*\br="(\d+)"[^>]*\/>/g, (m, r) =>
      Number(r) > 10000 ? "" : m,
    );
    const cellRefs = [...text.matchAll(/<c r="([A-Z]+)(\d+)"/g)];
    if (!cellRefs.length) continue;
    const maxRow = Math.max(...cellRefs.map((m) => Number(m[2])));
    const maxCol = Math.max(...cellRefs.map((m) => colToNum(m[1])));
    text = text.replace(/sqref="([^"]+)"/g, (_m, sqref: string) => {
      const clamped = sqref.replace(
        /([A-Z]+)(\d+):([A-Z]+)(\d+)/g,
        (_r, c1, r1, c2, r2) =>
          `${c1}${r1}:${numToCol(Math.min(colToNum(c2), maxCol))}${Math.min(Number(r2), maxRow)}`,
      );
      return `sqref="${clamped}"`;
    });
    text = text.replace(
      /(<dimension ref="[A-Z]+\d+:[A-Z]+)\d+(")/,
      (_m, pre, post) => `${pre}${maxRow}${post}`,
    );
    if (text !== original) {
      zip.file(name, text);
      changed = true;
    }
  }
  if (!changed) return input;
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

export async function loadWorkbook(fileOrBuffer: string | Buffer): Promise<ExcelJS.Workbook> {
  const buffer =
    typeof fileOrBuffer === "string" ? await fs.readFile(fileOrBuffer) : fileOrBuffer;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await sanitizeWorkbookBuffer(buffer)) as any);
  return wb;
}
