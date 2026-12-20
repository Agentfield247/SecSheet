/**
 * Programmatic verification of a completed workbook against the original:
 * tabs, formulas, merges, dropdown validations, citations, amber flags.
 * Usage: npm run verify -- [completed.xlsx] [original.xlsx]
 */
import ExcelJS from "exceljs";
import path from "node:path";

const completed = process.argv[2] ?? "/tmp/completed.xlsx";
const original =
  process.argv[3] ??
  path.join(process.cwd(), "examples/sample-workspace/Sample_Enterprise_Security_Questionnaire.xlsx");

async function load(file: string) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  return wb;
}

const [orig, out] = [await load(original), await load(completed)];
let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
};

check(
  "all tabs preserved in order",
  JSON.stringify(orig.worksheets.map((w) => w.name)) === JSON.stringify(out.worksheets.map((w) => w.name)),
  out.worksheets.map((w) => w.name).join(", "),
);

let formulas = 0, formulasOk = 0, merges = 0, mergesOk = 0, validations = 0, validationsOk = 0;
let answered = 0, cited = 0, amber = 0, notes = 0;
for (const ws of orig.worksheets) {
  const ows = out.getWorksheet(ws.name)!;
  merges += Object.keys((ws as any)._merges ?? {}).length;
  mergesOk += Object.keys((ows as any)._merges ?? {}).length;
  ws.eachRow((row, r) => {
    row.eachCell((cell, c) => {
      const ocell = ows.getCell(r, c);
      const v: any = cell.value;
      if (v && typeof v === "object" && "formula" in v) {
        formulas++;
        if ((ocell.value as any)?.formula === v.formula) formulasOk++;
      }
      if ((cell as any).dataValidation?.type === "list") {
        validations++;
        if ((ocell as any).dataValidation?.type === "list") validationsOk++;
        if (ocell.value === "Yes" || ocell.value === "No" || ocell.value === "N/A") answered++;
      }
      if (typeof ocell.value === "string" && /\[.+\.(pdf|md)/.test(ocell.value)) cited++;
      if ((ocell.fill as any)?.fgColor?.argb === "FFFEF3C7") amber++;
      if ((ocell as any).note) notes++;
    });
  });
}
check("summary formulas intact", formulas > 0 && formulas === formulasOk, `${formulasOk}/${formulas}`);
check("merged cells intact", merges > 0 && merges === mergesOk, `${mergesOk}/${merges}`);
check("dropdown validations intact", validations > 0 && validations === validationsOk, `${validationsOk}/${validations}`);
check("dropdown answers written", answered >= 25, `${answered} Yes/No/N/A answers`);
check("citations written to comments", cited >= 35, `${cited} cells cite a source document`);
check("review cells amber-highlighted", amber >= 4, `${amber} amber cells`);
check("cell notes attached", notes >= 40, `${notes} notes`);

console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll verification checks passed.");
process.exitCode = failures ? 1 : 0;
