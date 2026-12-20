import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { loadWorkbook } from "../../../src/core/spreadsheet/detector.ts";
import { applyAnswers, workbookToBuffer } from "../../../src/core/spreadsheet/writer.ts";
import type { AnsweredQuestion } from "../../../src/core/types.ts";
import { ensureSampleFixtures } from "../../../src/core/sample-fixtures.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Apply the reviewed (possibly edited) answers to the original workbook. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      answered: AnsweredQuestion[];
      workbookBase64?: string;
      filename?: string;
    };
    if (!Array.isArray(body.answered) || !body.answered.length) {
      return NextResponse.json({ error: "Nothing to export yet." }, { status: 400 });
    }
    if (!body.workbookBase64) await ensureSampleFixtures();
    const original = body.workbookBase64
      ? Buffer.from(body.workbookBase64, "base64")
      : await fs.readFile(
          path.join(process.cwd(), "examples/sample-workspace/Sample_Enterprise_Security_Questionnaire.xlsx"),
        );
    const wb = await loadWorkbook(original);
    // An answer the reviewer filled in by hand is no longer "needs review"
    // unless it is still blank.
    const items = body.answered.map((a) => {
      // Guardrails on export: invalid dropdown values are never written,
      // and a rejected/undecided AI suggestion never enters the workbook.
      const invalidDropdown =
        !!a.allowedValues?.length &&
        !!a.result.answer.trim() &&
        !a.allowedValues.includes(a.result.answer);
      const rejectedSuggestionText =
        a.result.suggestion &&
        a.result.suggestion_decision !== "accepted" &&
        a.result.suggestion_decision !== "edited" &&
        (a.result.answer === a.result.suggestion.draft_answer ||
          a.result.answer === a.result.suggestion.text);
      const answer = invalidDropdown || rejectedSuggestionText ? "" : a.result.answer;
      return {
        ...a,
        result: {
          ...a.result,
          answer,
          needs_human_review: a.result.needs_human_review && !answer.trim(),
        },
      };
    });
    applyAnswers(wb, items);
    const out = await workbookToBuffer(wb);
    const name = (body.filename ?? "questionnaire.xlsx").replace(/\.(xlsx|csv)$/i, "") + "-completed.xlsx";
    return new NextResponse(new Uint8Array(out), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${name}"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Export failed: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    );
  }
}
