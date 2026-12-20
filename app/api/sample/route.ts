import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { parseDirectory } from "../../../src/core/knowledge/parser.ts";
import { fillQuestionnaireBuffer } from "../../../src/core/pipeline.ts";
import { ensureSampleFixtures } from "../../../src/core/sample-fixtures.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SAMPLE = path.join(process.cwd(), "examples/sample-workspace");

export async function GET() {
  try {
    await ensureSampleFixtures();
    const chunks = await parseDirectory(path.join(SAMPLE, "security-docs"));
    const file = "Sample_Enterprise_Security_Questionnaire.xlsx";
    const input = await fs.readFile(path.join(SAMPLE, file));
    const { answered } = await fillQuestionnaireBuffer(input, file, chunks, { provider: "mock" });
    return NextResponse.json({ filename: file, answered, sources: [...new Set(chunks.map((c) => c.source))] });
  } catch (err) {
    return NextResponse.json(
      { error: `Could not load the sample workspace: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    );
  }
}
