import { promises as fs } from "node:fs";
import path from "node:path";
import type { AnsweredQuestion, Chunk } from "./types.ts";
import { parseDirectory } from "./knowledge/parser.ts";
import { Retriever, loadIndex, saveIndex } from "./knowledge/retriever.ts";
import { answerQuestion, providerFromEnv, type ResponderOptions } from "./knowledge/responder.ts";
import { detectQuestions, loadWorkbook } from "./spreadsheet/detector.ts";
import { applyAnswers, workbookToBuffer, writeWorkbook } from "./spreadsheet/writer.ts";
import { applyCsvAnswers, detectCsvQuestions, parseCsv, toCsv } from "./spreadsheet/csv.ts";
import { buildAuditTrail } from "./spreadsheet/audit.ts";

export const INDEX_DIR = ".secsheet";

export async function indexDocuments(docsDir: string, indexDir = INDEX_DIR): Promise<Chunk[]> {
  const chunks = await parseDirectory(docsDir);
  await saveIndex(indexDir, chunks);
  return chunks;
}

export async function getChunks(
  docsDir?: string,
  indexDir = INDEX_DIR,
): Promise<Chunk[]> {
  const existing = await loadIndex(indexDir);
  if (existing?.length) return existing;
  if (docsDir) return indexDocuments(docsDir, indexDir);
  return [];
}

export async function answerAll(
  questions: ReturnType<typeof detectQuestions>,
  chunks: Chunk[],
  opts: ResponderOptions = providerFromEnv(),
  onProgress?: (done: number, total: number) => void,
): Promise<AnsweredQuestion[]> {
  const retriever = new Retriever(chunks);
  const out: AnsweredQuestion[] = [];
  for (const [i, q] of questions.entries()) {
    const evidence = await retriever.search(q.text, 5);
    const result = await answerQuestion(q.text, evidence, q.allowedValues, opts);
    out.push({ ...q, result });
    onProgress?.(i + 1, questions.length);
  }
  return out;
}

export interface FillResult {
  answered: AnsweredQuestion[];
  auditTrail: string;
  outputBuffer?: Buffer;
}

export async function fillQuestionnaireBuffer(
  input: Buffer,
  filename: string,
  chunks: Chunk[],
  opts: ResponderOptions = providerFromEnv(),
  onProgress?: (done: number, total: number) => void,
): Promise<FillResult> {
  const sources = [...new Set(chunks.map((c) => c.source))];
  if (filename.toLowerCase().endsWith(".csv")) {
    const rows = parseCsv(input.toString("utf8"));
    const questions = detectCsvQuestions(rows);
    const answered = await answerAll(questions, chunks, opts, onProgress);
    const csv = toCsv(applyCsvAnswers(rows, answered));
    return {
      answered,
      auditTrail: buildAuditTrail(answered, { questionnaire: filename, provider: opts.provider ?? "mock", sources }),
      outputBuffer: Buffer.from(csv, "utf8"),
    };
  }
  const wb = await loadWorkbook(input);
  const questions = detectQuestions(wb);
  const answered = await answerAll(questions, chunks, opts, onProgress);
  applyAnswers(wb, answered);
  return {
    answered,
    auditTrail: buildAuditTrail(answered, { questionnaire: filename, provider: opts.provider ?? "mock", sources }),
    outputBuffer: await workbookToBuffer(wb),
  };
}

export async function fillQuestionnaireFile(
  inputFile: string,
  outFile: string,
  chunks: Chunk[],
  opts: ResponderOptions = providerFromEnv(),
  onProgress?: (done: number, total: number) => void,
): Promise<FillResult & { auditFile: string }> {
  const input = await fs.readFile(inputFile);
  const result = await fillQuestionnaireBuffer(
    input,
    path.basename(inputFile),
    chunks,
    opts,
    onProgress,
  );
  await fs.mkdir(path.dirname(path.resolve(outFile)), { recursive: true });
  await fs.writeFile(outFile, result.outputBuffer!);
  const auditFile = outFile.replace(/\.(xlsx|csv)$/i, "") + "-audit-trail.md";
  await fs.writeFile(auditFile, result.auditTrail);
  return { ...result, auditFile };
}

export { writeWorkbook };
