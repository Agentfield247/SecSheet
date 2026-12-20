import path from "node:path";
import { NextResponse } from "next/server";
import { parseDirectory } from "../../../src/core/knowledge/parser.ts";
import { fillQuestionnaireBuffer, getChunks } from "../../../src/core/pipeline.ts";
import { providerFromEnv } from "../../../src/core/knowledge/responder.ts";
import { ensureSampleFixtures } from "../../../src/core/sample-fixtures.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Fill an uploaded questionnaire against your local index (.secsheet/) if you
 * have run `secsheet index`, otherwise against the bundled sample documents
 * so the studio works out of the box. The file never leaves this machine.
 */
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Choose an .xlsx or .csv questionnaire first." }, { status: 400 });
    }
    if (!/\.(xlsx|csv)$/i.test(file.name)) {
      return NextResponse.json({ error: "That file is not an .xlsx or .csv questionnaire." }, { status: 400 });
    }
    let chunks = await getChunks();
    let usingSampleDocs = false;
    if (!chunks.length) {
      await ensureSampleFixtures();
      chunks = await parseDirectory(path.join(process.cwd(), "examples/sample-workspace/security-docs"));
      usingSampleDocs = true;
    }
    const input = Buffer.from(await file.arrayBuffer());
    const { answered } = await fillQuestionnaireBuffer(input, file.name, chunks, providerFromEnv());
    if (!answered.length) {
      return NextResponse.json(
        { error: "No questions were found. SecSheet looks for a header row with Question and Answer columns." },
        { status: 422 },
      );
    }
    return NextResponse.json({
      filename: file.name,
      answered,
      workbookBase64: input.toString("base64"),
      usingSampleDocs,
      sources: [...new Set(chunks.map((c) => c.source))],
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Could not read that questionnaire: ${err instanceof Error ? err.message : String(err)}` },
      { status: 500 },
    );
  }
}
