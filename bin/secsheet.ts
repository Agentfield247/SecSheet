#!/usr/bin/env tsx
/**
 * SecSheet CLI — local-first security questionnaire filler.
 *   secsheet init
 *   secsheet index ./security-docs
 *   secsheet fill buyer-questionnaire.xlsx --out completed.xlsx [--docs ./security-docs] [--studio]
 *   secsheet studio
 * Documents never leave this machine unless you configure a BYOK provider.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { INDEX_DIR, fillQuestionnaireFile, getChunks, indexDocuments } from "../src/core/pipeline.ts";
import { providerFromEnv } from "../src/core/knowledge/responder.ts";

const TEMPLATES: Record<string, string> = {
  "encryption.md": `# Encryption Policy\n\n## Encryption at Rest\n\n[Describe: algorithm (e.g. AES-256), key management (e.g. AWS KMS), key rotation period.]\n\n## Encryption in Transit\n\n[Describe: TLS versions supported, internal service communication.]\n`,
  "access-control.md": `# Access Control Policy\n\n## Authentication\n\n[Describe: MFA enforcement, SSO/SAML support, password hashing.]\n\n## Authorization\n\n[Describe: RBAC model, least privilege, access review cadence, offboarding timeframe.]\n`,
  "incident-response.md": `# Incident Response Plan\n\n## Detection and Triage\n\n[Describe: monitoring, on-call, triage timeframe.]\n\n## Customer Notification\n\n[Describe: breach notification commitment, e.g. within 72 hours of confirmation.]\n`,
  "sdlc.md": `# Secure SDLC Policy\n\n## Code Review and Testing\n\n[Describe: peer review, automated tests, static analysis.]\n\n## Vulnerability Management\n\n[Describe: dependency scanning cadence, patch SLAs, penetration testing.]\n`,
  "vendor-risk.md": `# Vendor Risk Policy\n\n## Subprocessor Review\n\n[Describe: onboarding review, DPA requirements, reassessment cadence.]\n\n## Subprocessor Changes\n\n[Describe: notice period before adding a new subprocessor.]\n`,
};

const ENV_EXAMPLE = `# SecSheet runs fully offline by default (deterministic extractive mode).
# Optional: pick an AI provider. Your documents are only sent to the provider YOU configure.
# SECSHEET_PROVIDER=ollama        # 100% local via Ollama (http://localhost:11434)
# SECSHEET_PROVIDER=openai        # bring your own key
# SECSHEET_PROVIDER=anthropic
# SECSHEET_PROVIDER=groq
# SECSHEET_PROVIDER=gemini
# SECSHEET_MODEL=                 # optional model override
# OPENAI_API_KEY=
# ANTHROPIC_API_KEY=
# GROQ_API_KEY=
# GEMINI_API_KEY=
# OLLAMA_BASE_URL=http://localhost:11434
`;

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function init(): Promise<void> {
  await fs.mkdir("security-docs", { recursive: true });
  for (const [name, body] of Object.entries(TEMPLATES)) {
    const file = path.join("security-docs", name);
    try {
      await fs.writeFile(file, body, { flag: "wx" });
      console.log(`  created ${file}`);
    } catch {
      console.log(`  kept existing ${file}`);
    }
  }
  try {
    await fs.writeFile(".env.example", ENV_EXAMPLE, { flag: "wx" });
    console.log("  created .env.example");
  } catch {
    console.log("  kept existing .env.example");
  }
  console.log("\nNext: put your SOC 2 report and policies in ./security-docs, fill in the templates, then run:");
  console.log("  secsheet index ./security-docs");
  console.log("  secsheet fill buyer-questionnaire.xlsx --out completed.xlsx");
}

async function index(dir: string): Promise<void> {
  const chunks = await indexDocuments(dir);
  const sources = [...new Set(chunks.map((c) => c.source))];
  console.log(`Indexed ${chunks.length} chunks from ${sources.length} document(s): ${sources.join(", ")}`);
  console.log(`Local index saved to ${INDEX_DIR}/index.json (nothing was uploaded).`);
}

async function fill(input: string): Promise<void> {
  const out = arg("--out") ?? input.replace(/\.(xlsx|csv)$/i, "-completed.$1");
  const docs = arg("--docs") ?? "security-docs";
  const chunks = await getChunks(docs);
  if (!chunks.length) {
    console.error("No indexed documents found. Run `secsheet index ./security-docs` first.");
    process.exitCode = 1;
    return;
  }
  const opts = providerFromEnv();
  console.log(`Answering with provider "${opts.provider}" from ${chunks.length} local evidence chunks…`);
  const result = await fillQuestionnaireFile(input, out, chunks, opts, (done, total) => {
    const bar = "█".repeat(Math.round((done / total) * 28)).padEnd(28, "░");
    process.stdout.write(`\r  [${bar}] ${done}/${total} questions`);
  });
  process.stdout.write("\n");
  const flagged = result.answered.filter((a) => a.result.needs_human_review).length;
  const high = result.answered.filter((a) => a.result.confidence === "high" && !a.result.needs_human_review).length;
  console.log(`Done: ${result.answered.length} questions, ${high} high-confidence, ${flagged} flagged amber for your review.`);
  console.log(`  Workbook:    ${out}`);
  console.log(`  Audit trail: ${result.auditFile}`);
  if (process.argv.includes("--studio")) await studio();
}

async function studio(): Promise<void> {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const built = await fs.stat(path.join(root, ".next/BUILD_ID")).catch(() => null);
  const cmd = built ? ["start"] : ["dev"];
  console.log(`Starting SecSheet Review Studio at http://localhost:3000/studio (${built ? "production build" : "dev mode — run npm run build for production"})…`);
  const child = spawn("npx", ["next", ...cmd, "-p", "3000"], { cwd: root, stdio: "inherit" });
  await new Promise<void>((resolve) => child.on("exit", () => resolve()));
}

const [command, target] = process.argv.slice(2);
switch (command) {
  case "init":
    await init();
    break;
  case "index":
    await index(target ?? "security-docs");
    break;
  case "fill":
    if (!target) { console.error("Usage: secsheet fill <questionnaire.xlsx|csv> --out completed.xlsx"); process.exitCode = 1; }
    else await fill(target);
    break;
  case "studio":
    await studio();
    break;
  default:
    console.log(`SecSheet — fill security questionnaires locally from your own SOC 2 and policy docs.

Commands:
  secsheet init                                  Scaffold ./security-docs with starter policy templates
  secsheet index ./security-docs                 Index your local documents (page/section citations kept)
  secsheet fill q.xlsx --out completed.xlsx      Fill a questionnaire, preserving its exact layout
  secsheet studio                                Open the local Review Studio at http://localhost:3000/studio

Privacy: everything runs on this machine by default. Optional AI providers
(Ollama local, or BYOK OpenAI/Anthropic/Groq/Gemini) are configured in .env — see .env.example.
License: Fair-Source / Source-Available (FSL-1.1-Apache-2.0). See LICENSE.`);
}
