import { before, test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { parseDirectory, parseMarkdownText } from "../src/core/knowledge/parser.ts";
import { Retriever } from "../src/core/knowledge/retriever.ts";
import { answerFromEvidence, answerQuestion, parseModelJson } from "../src/core/knowledge/responder.ts";
import { detectQuestions, loadWorkbook } from "../src/core/spreadsheet/detector.ts";
import { applyAnswers } from "../src/core/spreadsheet/writer.ts";
import { detectCsvQuestions, parseCsv, applyCsvAnswers, toCsv } from "../src/core/spreadsheet/csv.ts";
import { answerAll } from "../src/core/pipeline.ts";
import { buildAuditTrail } from "../src/core/spreadsheet/audit.ts";
import { ensureSampleFixtures } from "../src/core/sample-fixtures.ts";

const SAMPLE = path.join(process.cwd(), "examples/sample-workspace");

// Sample binaries are generated locally (not pushed as text); create any
// that are missing so a fresh clone can run the suite.
before(async () => { await ensureSampleFixtures(); });

test("parser keeps exact PDF page numbers and sections", async () => {
  const chunks = await parseDirectory(path.join(SAMPLE, "security-docs"));
  const mfa = chunks.find((c) => c.text.includes("Multi-factor authentication"));
  assert.equal(mfa?.page, 2);
  assert.match(mfa?.section ?? "", /LOGICAL ACCESS/);
  const ir = chunks.find((c) => c.text.includes("incident response plan defines"));
  assert.equal(ir?.page, 5);
  assert.ok(!chunks.some((c) => c.text.trim() === "Sample Company Inc. — SOC 2 Type II Report 2026 (SAMPLE)"));
});

test("markdown parser keeps section headings", () => {
  const chunks = parseMarkdownText("p.md", "# Title\n\n## Encryption\n\nAES-256 at rest.\n");
  assert.equal(chunks.at(-1)?.section, "Encryption");
});

test("retriever ranks the right chunk first", async () => {
  const chunks = await parseDirectory(path.join(SAMPLE, "security-docs"));
  const r = new Retriever(chunks);
  const hits = await r.search("Is data encrypted at rest with AES-256?", 5);
  assert.match(hits[0].text, /AES-256/);
  assert.equal(hits[0].page, 3);
});

test("responder answers Yes/No from evidence with citation", async () => {
  const chunks = await parseDirectory(path.join(SAMPLE, "security-docs"));
  const r = new Retriever(chunks);
  const yes = answerFromEvidence(
    "Is multi-factor authentication enforced for production systems?",
    await r.search("Is multi-factor authentication enforced for production systems?"),
    ["Yes", "No", "N/A"],
  );
  assert.equal(yes.answer, "Yes");
  assert.match(yes.citation, /p\. 2/);
  const no = answerFromEvidence(
    "Do you sell customer data to third parties?",
    await r.search("Do you sell customer data to third parties?"),
    ["Yes", "No", "N/A"],
  );
  assert.equal(no.answer, "No");
});

test("anti-hallucination: roadmap, indemnity, missing evidence are flagged", async () => {
  const chunks = await parseDirectory(path.join(SAMPLE, "security-docs"));
  const r = new Retriever(chunks);
  for (const q of [
    "Will you achieve FedRAMP High by 2027 on your roadmap?",
    "Do you accept unlimited liability and indemnify the buyer?",
    "Is customer data protected with post-quantum cryptography algorithms?",
    "Do you provide a dedicated on-site security guard at every customer location?",
  ]) {
    const a = answerFromEvidence(q, await r.search(q), ["Yes", "No", "N/A"]);
    assert.equal(a.needs_human_review, true, q);
    assert.equal(a.confidence, "low", q);
    assert.equal(a.answer, "", q); // never write a value the dropdown rejects
  }
});

test("negated questions confirmed by negative evidence answer Yes", async () => {
  const chunks = await parseDirectory(path.join(SAMPLE, "security-docs"));
  const r = new Retriever(chunks);
  const q = "Are customer passwords hashed and never stored in plaintext?";
  assert.equal(answerFromEvidence(q, await r.search(q), ["Yes", "No", "N/A"]).answer, "Yes");
  const q2 = "Do you hold a SOC 2 Type II report with an unqualified opinion?";
  assert.equal(answerFromEvidence(q2, await r.search(q2), ["Yes", "No", "N/A"]).answer, "Yes");
});

test("model JSON is validated; garbage is discarded", () => {
  assert.equal(parseModelJson("not json at all"), null);
  assert.equal(parseModelJson('{"answer": 42}'), null);
  const ok = parseModelJson('prefix {"answer":"Yes","confidence":"high","citation":"[x.pdf, p. 1]","evidence_quote":"q","needs_human_review":false} suffix');
  assert.equal(ok?.answer, "Yes");
});

// Medium-confidence evidence (score below the "strong" bar): hybrid routing
// sends these to the AI when a provider is enabled.
const mediumChunk = {
  id: "t1", source: "policy.md", section: "Access Control",
  text: "Multi-factor authentication is enforced for production systems. Access to production systems is controlled with multi-factor authentication and role-based permissions.",
  score: 0.2, overlap: 0.4,
};
const strongChunk = { ...mediumChunk, score: 0.5, overlap: 0.8 };

test("LLM provider path uses injected fetch and rejects off-dropdown answers", async () => {
  const q = "Is multi-factor authentication enforced for production systems?";
  const evidence = [mediumChunk];
  const fetchFn = async () =>
    new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify({ answer: "Absolutely", confidence: "high", citation: "", evidence_quote: "", needs_human_review: false }) } }] }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  const a = await answerQuestion(q, evidence, ["Yes", "No", "N/A"], { provider: "openai", apiKey: "test", fetchFn: fetchFn as any });
  assert.equal(a.needs_human_review, true);
  assert.equal(a.answered_by, "evidence"); // discarded AI output is not an AI answer
});

test("detector finds 44 questions, skips instructions/summary, reads dropdowns", async () => {
  const wb = await loadWorkbook(path.join(SAMPLE, "Sample_Enterprise_Security_Questionnaire.xlsx"));
  const questions = detectQuestions(wb);
  assert.equal(questions.length, 44);
  assert.ok(!questions.some((q) => q.sheet === "Instructions" || q.sheet === "Summary"));
  assert.ok(questions.some((q) => q.allowedValues?.join() === "Yes,No,N/A"));
});

test("writer preserves tabs, formulas, merges, validations; flags amber with note", async () => {
  const input = path.join(SAMPLE, "Sample_Enterprise_Security_Questionnaire.xlsx");
  const chunks = await parseDirectory(path.join(SAMPLE, "security-docs"));
  const wb = await loadWorkbook(input);
  const answered = await answerAll(detectQuestions(wb), chunks, { provider: "mock" });
  applyAnswers(wb, answered);
  const tmp = "/tmp/secsheet-test-completed.xlsx";
  await wb.xlsx.writeFile(tmp);

  const out = new ExcelJS.Workbook();
  await out.xlsx.readFile(tmp);
  assert.deepEqual(out.worksheets.map((w) => w.name), [
    "Instructions", "Access Control", "Data Encryption", "Incident Response",
    "AI Governance", "Edge Cases", "Summary",
  ]);
  const summary = out.getWorksheet("Summary")!;
  assert.match(String((summary.getCell("B3").value as any).formula), /COUNTIF/);
  const access = out.getWorksheet("Access Control")!;
  assert.equal(access.getCell("C4").value, "Yes");
  assert.match(String(access.getCell("D4").value), /p\. 2/);
  assert.equal((access.getCell("C4") as any).dataValidation?.type, "list");
  assert.ok(Object.keys((access as any)._merges ?? {}).length >= 2, "merged headers survive");
  const edge = out.getWorksheet("Edge Cases")!;
  const flagged = edge.getCell("C5"); // FedRAMP roadmap
  assert.ok(!flagged.value);
  assert.equal((flagged.fill as any)?.fgColor?.argb, "FFFEF3C7");
  assert.match(JSON.stringify((flagged as any).note), /needs human review/i);
  const stats = {
    high: answered.filter((a) => a.result.confidence === "high").length,
    flagged: answered.filter((a) => a.result.needs_human_review).length,
  };
  assert.equal(stats.flagged, 5);
  assert.ok(stats.high >= 35, `expected >=35 high, got ${stats.high}`);
});

test("CSV questionnaires are detected and filled", async () => {
  const rows = parseCsv('Question,Answer,Comments\n"Is MFA enforced for production access?",,\n"Do you sell customer data?",,\n');
  const questions = detectCsvQuestions(rows);
  assert.equal(questions.length, 2);
  const chunks = await parseDirectory(path.join(SAMPLE, "security-docs"));
  const answered = await answerAll(questions, chunks, { provider: "mock" });
  const out = toCsv(applyCsvAnswers(rows, answered));
  assert.match(out, /Yes/);
  assert.match(out, /No/);
  assert.match(out, /Sample_SOC2_Report_2026\.pdf/);
});

test("detector handles HECVAT-style tabs (ID + formula question + Answer/Additional Information)", async () => {
  // Mirrors EDUCAUSE HECVAT 4.x vendor tabs, verified 2026-12-16: question
  // text is a VLOOKUP into a Questions reference sheet, no Question header,
  // evaluation/backend tabs must be skipped, formula answers skipped.
  const wb = new ExcelJS.Workbook();
  const questions = wb.addWorksheet("Questions");
  questions.addRow(["New ID", "Question"]);
  questions.addRow(["DOCU-01", "Does the provider maintain a documented information security policy?"]);
  questions.addRow(["DOCU-02", "Is multi-factor authentication enforced for administrative access?"]);
  const org = wb.addWorksheet("Organization");
  org.addRow(["", "", "Answer", "Additional Information", "Guidance", "Analyst Notes"]);
  org.addRow(["DOCU-01", { formula: 'VLOOKUP($A2,Questions!$A$2:$B$3,2,0)&""' }, "", "", "", ""]);
  org.addRow(["DOCU-02", { formula: 'VLOOKUP($A3,Questions!$A$2:$B$3,2,0)&""' }, "", "", "", ""]);
  org.addRow(["GNRL-01", { formula: 'VLOOKUP($A4,Questions!$A$2:$B$3,2,0)&""' }, { formula: '"auto"' }, "", "", ""]);
  const evaluation = wb.addWorksheet("Institution Evaluation");
  evaluation.addRow(["Question", "Vendor Response", "Comments"]);
  evaluation.addRow(["Should never be detected as a vendor question?", "", ""]);
  const found = detectQuestions(wb);
  assert.equal(found.length, 2);
  assert.match(found[0].text, /information security policy/);
  assert.equal(found[0].answerCol, 3);
  assert.equal(found[0].commentsCol, 4);
});

test("loadWorkbook survives phantom whole-grid validation ranges (HECVAT)", async () => {
  // HECVAT 4.1.6 carries sqref ranges to XFD1048576; ExcelJS expands them
  // cell-by-cell and hangs. loadWorkbook must clamp them to content bounds.
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  ws.addRow(["Question", "Answer", "Comments"]);
  ws.addRow(["Is MFA enforced for production access?", "", ""]);
  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  const sheetName = Object.keys(zip.files).find((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))!;
  let xml = await zip.file(sheetName)!.async("string");
  xml = xml.replace(
    "</sheetData>",
    '</sheetData><dataValidations count="1"><dataValidation type="any" sqref="A1:XFD1048576"/></dataValidations>',
  );
  zip.file(sheetName, xml);
  const poisoned = await zip.generateAsync({ type: "nodebuffer" });
  const loaded = await loadWorkbook(poisoned);
  assert.equal(detectQuestions(loaded).length, 1);
});

test("sample fixtures exist and are non-trivial", async () => {
  const pdf = await fs.stat(path.join(SAMPLE, "security-docs/Sample_SOC2_Report_2026.pdf"));
  const xlsx = await fs.stat(path.join(SAMPLE, "Sample_Enterprise_Security_Questionnaire.xlsx"));
  assert.ok(pdf.size > 5000 && xlsx.size > 5000);
});

test("AI flagging: mock mode answers are evidence, never AI", async () => {
  const a = await answerQuestion(
    "Describe how access to production systems is controlled.",
    [strongChunk], undefined, { provider: "mock" },
  );
  assert.equal(a.answered_by, "evidence");
  assert.equal(a.ai_provider, undefined);
});

test("AI flagging: descriptive answer via provider is marked AI-answered everywhere", async () => {
  let calls = 0;
  const fetchFn = async () => {
    calls++;
    return new Response(
      JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        answer: "Access is controlled with multi-factor authentication and role-based permissions.",
        confidence: "high", citation: "[policy.md — Access Control]",
        evidence_quote: "Access to production systems is controlled with multi-factor authentication and role-based permissions.",
        needs_human_review: false,
      }) } }] }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
  const q = "Describe how access to production systems is controlled.";
  const a = await answerQuestion(q, [strongChunk], undefined, { provider: "openai", apiKey: "test", fetchFn: fetchFn as any });
  assert.equal(calls, 1);
  assert.equal(a.answered_by, "ai");
  assert.equal(a.ai_provider, "openai");

  // Excel: flag in Comments + note, no amber fill (amber = human review only).
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  ws.addRow(["Question", "Answer", "Comments"]);
  ws.addRow([q, "", ""]);
  applyAnswers(wb, [{ id: "Sheet1!2", sheet: "Sheet1", row: 2, questionCol: 1, answerCol: 2, commentsCol: 3, text: q, result: a }]);
  assert.match(String(ws.getCell("C2").value), /AI-ANSWERED \(openai\) — please check before sending:/);
  assert.match(JSON.stringify((ws.getCell("B2") as any).note), /AI-ANSWERED/);
  assert.notEqual((ws.getCell("B2").fill as any)?.fgColor?.argb, "FFFEF3C7");

  // Medium-confidence Yes/No also routes to AI and is flagged.
  const mediumFetch = async () => new Response(
    JSON.stringify({ choices: [{ message: { content: JSON.stringify({
      answer: "Yes", confidence: "medium", citation: "[policy.md — Access Control]",
      evidence_quote: "Multi-factor authentication is enforced for production systems.",
      needs_human_review: false,
    }) } }] }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
  const m = await answerQuestion(
    "Is multi-factor authentication enforced for production systems?",
    [mediumChunk], ["Yes", "No", "N/A"],
    { provider: "groq", apiKey: "test", fetchFn: mediumFetch as any },
  );
  assert.equal(m.answered_by, "ai");
  assert.equal(m.ai_provider, "groq");

  // CSV: same prefix in comments.
  const rows = [["Question", "Answer", "Comments"], [q, "", ""]];
  const csvOut = toCsv(applyCsvAnswers(rows, [{ id: "CSV!2", sheet: "CSV", row: 2, questionCol: 1, answerCol: 2, commentsCol: 3, text: q, result: a }]));
  assert.match(csvOut, /AI-ANSWERED \(openai\) — please check before sending:/);
});

test("AI flagging: high-confidence Yes/No never calls the model", async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; throw new Error("must not be called"); };
  const a = await answerQuestion(
    "Is multi-factor authentication enforced for production systems?",
    [strongChunk], ["Yes", "No", "N/A"],
    { provider: "openai", apiKey: "test", fetchFn: fetchFn as any },
  );
  assert.equal(calls, 0);
  assert.equal(a.answer, "Yes");
  assert.equal(a.confidence, "high");
  assert.equal(a.answered_by, "evidence");
});

test("AI flagging: audit trail counts and labels AI-answered answers", () => {
  const base = { id: "S!2", sheet: "S", row: 2, questionCol: 1, answerCol: 2, commentsCol: 3, text: "Describe access control?" };
  const trail = buildAuditTrail([
    { ...base, result: { answer: "AI text", confidence: "high", citation: "[policy.md]", evidence_quote: "q", needs_human_review: false, answered_by: "ai", ai_provider: "groq" } },
    { ...base, id: "S!3", row: 3, result: { answer: "Yes", confidence: "high", citation: "[policy.md]", evidence_quote: "q", needs_human_review: false, answered_by: "evidence" } },
  ], { questionnaire: "q.xlsx", provider: "groq", sources: ["policy.md"] });
  assert.match(trail, /\| AI-answered \(flagged for your check\) \| 1 \|/);
  assert.match(trail, /AI-ANSWERED \(groq\) — please check before sending/);
  assert.match(trail, /— evidence/);
});

/* ---------------- AI suggestion mode ---------------- */

function suggestionFetch(payload: unknown, counter?: { calls: number }) {
  return async () => {
    if (counter) counter.calls++;
    return new Response(
      JSON.stringify({ choices: [{ message: { content: typeof payload === "string" ? payload : JSON.stringify(payload) } }] }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
}

const legalSuggestion = {
  text: "The buyer is asking you to accept unlimited liability. Most startups refuse or cap liability in their MSA. This is not legal advice — get a lawyer before agreeing to anything here.",
  draft_answer: "Liability is governed by our master services agreement.",
  verify_checklist: ["Check your MSA liability cap", "Ask a lawyer before agreeing"],
};

test("suggestion: legal question stays blank+amber with a legal suggestion", async () => {
  const a = await answerQuestion(
    "Do you accept unlimited liability and indemnify the buyer against all losses?",
    [strongChunk], ["Yes", "No", "N/A"],
    { provider: "openai", apiKey: "test", fetchFn: suggestionFetch(legalSuggestion) as any },
  );
  assert.equal(a.answer, "");
  assert.equal(a.confidence, "low");
  assert.equal(a.needs_human_review, true);
  assert.equal(a.answered_by, "evidence");
  assert.equal(a.suggestion?.kind, "legal");
  assert.equal(a.suggestion?.provider, "openai");
  assert.match(a.suggestion?.text ?? "", /not legal advice/i);
  assert.ok((a.suggestion?.verify_checklist.length ?? 0) >= 1);
});

test("suggestion: no-evidence suggestion never enters the workbook", async () => {
  const q = "Do you provide a dedicated on-site security guard at every customer location?";
  const a = await answerQuestion(q, [], ["Yes", "No", "N/A"], {
    provider: "groq", apiKey: "test",
    fetchFn: suggestionFetch({
      text: "Your documents don't mention on-site guards. If you do provide them, a typical answer is Yes — only use this if it is true. To prove it, add a physical security policy.",
      draft_answer: "Yes",
      verify_checklist: ["Confirm guards are actually provided", "Add a physical security policy"],
    }) as any,
  });
  assert.equal(a.suggestion?.kind, "no-evidence");
  assert.equal(a.answer, "");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sheet1");
  ws.addRow(["Question", "Answer", "Comments"]);
  ws.addRow([q, "", ""]);
  applyAnswers(wb, [{ id: "Sheet1!2", sheet: "Sheet1", row: 2, questionCol: 1, answerCol: 2, commentsCol: 3, text: q, allowedValues: ["Yes", "No", "N/A"], result: a }]);
  assert.ok(!ws.getCell("B2").value, "answer cell stays blank");
  assert.equal((ws.getCell("B2").fill as any)?.fgColor?.argb, "FFFEF3C7");
  const allText = `${ws.getCell("B2").value ?? ""} ${ws.getCell("C2").value ?? ""} ${JSON.stringify((ws.getCell("B2") as any).note)}`;
  assert.ok(!allText.includes("on-site guards. If you do"), "suggestion text absent from workbook");
  assert.ok(!allText.includes("AI SUGGESTION"), "no suggestion label in workbook");
});

test("suggestion: audit trail contains suggestion, checklist, and count", async () => {
  const a = await answerQuestion(
    "Will you achieve FedRAMP High by 2027 on your roadmap?",
    [strongChunk], ["Yes", "No", "N/A"],
    { provider: "openai", apiKey: "test", fetchFn: suggestionFetch({
      text: "Options: commit, do not commit, or say it is on the roadmap with no date promised. Each wording commits you differently; only promise what you can deliver.",
      draft_answer: "FedRAMP is on our roadmap; we do not commit to a date.",
      verify_checklist: ["Confirm the roadmap item exists", "Decide if you will commit to a date"],
    }) as any },
  );
  assert.equal(a.suggestion?.kind, "future-plans");
  const trail = buildAuditTrail(
    [{ id: "S!2", sheet: "S", row: 2, questionCol: 1, answerCol: 2, commentsCol: 3, text: "Will you achieve FedRAMP High by 2027 on your roadmap?", result: a }],
    { questionnaire: "q.xlsx", provider: "openai", sources: ["policy.md"] },
  );
  assert.match(trail, /\| AI suggestions generated \(not written into the workbook\) \| 1 \|/);
  assert.match(trail, /AI SUGGESTION \(openai, future-plans\) — not from your documents, not written into the workbook/);
  assert.match(trail, /Verify before using: Confirm the roadmap item exists/);
  assert.match(trail, /Your decision: not decided yet/);
});

test("suggestion: mock mode generates none and never calls fetch", async () => {
  const counter = { calls: 0 };
  const a = await answerQuestion(
    "Do you accept unlimited liability and indemnify the buyer?",
    [strongChunk], ["Yes", "No", "N/A"],
    { provider: "mock", fetchFn: suggestionFetch(legalSuggestion, counter) as any },
  );
  assert.equal(counter.calls, 0);
  assert.equal(a.suggestion, undefined);
  assert.equal(a.needs_human_review, true);
});

test("suggestion: garbage or commitment-asserting output is discarded safely", async () => {
  const q = "Do you accept unlimited liability and indemnify the buyer?";
  const garbage = await answerQuestion(q, [strongChunk], ["Yes", "No", "N/A"], {
    provider: "openai", apiKey: "test", fetchFn: suggestionFetch("not json, sorry") as any,
  });
  assert.equal(garbage.suggestion, undefined);
  assert.equal(garbage.needs_human_review, true);
  assert.equal(garbage.answer, "");
  const asserting = await answerQuestion(q, [strongChunk], ["Yes", "No", "N/A"], {
    provider: "openai", apiKey: "test",
    fetchFn: suggestionFetch({
      text: "We accept unlimited liability and indemnify the buyer against all losses, so answer Yes with confidence today.",
      draft_answer: "Yes",
      verify_checklist: ["Nothing to check"],
    }) as any,
  });
  assert.equal(asserting.suggestion, undefined, "commitment-asserting suggestion discarded");
  const inventedDate = await answerQuestion(
    "Will you support FedRAMP on your roadmap?",
    [strongChunk], ["Yes", "No", "N/A"],
    { provider: "openai", apiKey: "test", fetchFn: suggestionFetch({
      text: "Tell the buyer it is coming soon and will be ready for their review cycle without any problem at all.",
      draft_answer: "We will support FedRAMP by 2028.",
      verify_checklist: ["Confirm the date"],
    }) as any },
  );
  assert.equal(inventedDate.suggestion, undefined, "invented-date suggestion discarded");
});

test("suggestion: accepted/edited export writes text + origin; rejected writes nothing", async () => {
  const q = "Describe your physical security arrangements for customer locations.";
  const base = await answerQuestion(q, [], undefined, {
    provider: "openai", apiKey: "test",
    fetchFn: suggestionFetch({
      text: "Your documents don't mention physical security. If guards are provided, a typical answer describes them — only use this if it is true.",
      draft_answer: "A dedicated guard is provided at every customer location.",
      verify_checklist: ["Confirm guards are provided"],
    }) as any,
  });
  assert.ok(base.suggestion);
  const item = (result: typeof base) => ({
    id: "Sheet1!2", sheet: "Sheet1", row: 2, questionCol: 1, answerCol: 2, commentsCol: 3, text: q, result,
  });
  // Accepted (verified in studio): draft enters workbook with origin record.
  const wb1 = new ExcelJS.Workbook();
  const ws1 = wb1.addWorksheet("Sheet1");
  ws1.addRow(["Question", "Answer", "Comments"]); ws1.addRow([q, "", ""]);
  applyAnswers(wb1, [item({ ...base, answer: base.suggestion!.draft_answer!, suggestion_decision: "accepted" })]);
  assert.equal(ws1.getCell("B2").value, "A dedicated guard is provided at every customer location.");
  assert.match(String(ws1.getCell("C2").value), /Began as an AI suggestion \(openai, no-evidence\), accepted and verified by the user/);
  assert.notEqual((ws1.getCell("B2").fill as any)?.fgColor?.argb, "FFFEF3C7");
  // Rejected: nothing written, amber stays.
  const wb2 = new ExcelJS.Workbook();
  const ws2 = wb2.addWorksheet("Sheet1");
  ws2.addRow(["Question", "Answer", "Comments"]); ws2.addRow([q, "", ""]);
  applyAnswers(wb2, [item({ ...base, suggestion_decision: "rejected" })]);
  assert.ok(!ws2.getCell("B2").value);
  assert.equal((ws2.getCell("B2").fill as any)?.fgColor?.argb, "FFFEF3C7");
  assert.ok(!String(ws2.getCell("C2").value).includes("dedicated guard is provided"));
  // Invalid dropdown value is never written, even if accepted.
  const wb3 = new ExcelJS.Workbook();
  const ws3 = wb3.addWorksheet("Sheet1");
  ws3.addRow(["Question", "Answer", "Comments"]); ws3.addRow([q, "", ""]);
  applyAnswers(wb3, [{ ...item({ ...base, answer: "Maybe", suggestion_decision: "accepted" }), allowedValues: ["Yes", "No", "N/A"] }]);
  assert.ok(!ws3.getCell("B2").value, "invalid dropdown value not written");
  assert.match(String(ws3.getCell("C2").value), /NEEDS HUMAN REVIEW/);
});
