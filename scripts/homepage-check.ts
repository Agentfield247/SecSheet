/**
 * Homepage + studio regression verification:
 * Playwright + axe-core (WCAG 2.2 AA) at 1440x900, 1280x800, 768x1024,
 * 390x844; zero horizontal overflow; zero console errors; simulator
 * Run/Reset and copy button work; /studio still loads the sample with
 * AI suggestion panels (stubbed OpenAI-compatible provider, no real key).
 * Usage: npm run build && npx tsx scripts/homepage-check.ts
 */
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:http";
import { promises as fs } from "node:fs";

const PORT = 3100;
const BASE = `http://localhost:${PORT}`;

/* Stub provider: suggestion JSON for flagged questions, grounded answer
   JSON (echoing the first evidence chunk) otherwise. */
const stub = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const parsed = JSON.parse(body || "{}");
    const system: string = parsed.messages?.[0]?.content ?? "";
    const prompt: string = parsed.messages?.[1]?.content ?? "";
    let content: string;
    if (system.includes("SUGGESTION")) {
      content = JSON.stringify({
        text: "Your documents do not cover this. If the control exists, a typical answer is to describe it plainly — only use this if it is true. This is not legal advice — get a lawyer before agreeing to anything here.",
        draft_answer: "To be confirmed by the team before sending.",
        verify_checklist: ["Confirm the control exists", "Find the policy that proves it"],
      });
    } else {
      const cite = prompt.match(/\[1\] ([^\n]+)/)?.[1] ?? "";
      const chunk = prompt.split("\n").slice(1).join(" ");
      const quote = (chunk.match(/[^.!?]+[.!?]/)?.[0] ?? chunk).trim().slice(0, 240);
      const allowed = prompt.match(/Allowed answer values \(pick exactly one\): ([^\n]+)/)?.[1]
        ?.split(",").map((s) => s.trim());
      content = JSON.stringify({
        answer: allowed?.[0] ?? quote,
        confidence: "high",
        citation: cite,
        evidence_quote: quote,
        needs_human_review: false,
      });
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
});
await new Promise<void>((r) => stub.listen(4010, r));

const server: ChildProcess = spawn("npx", ["next", "start", "-p", String(PORT)], {
  env: {
    ...process.env,
    SECSHEET_PROVIDER: "openai",
    SECSHEET_BASE_URL: "http://localhost:4010/v1",
    OPENAI_API_KEY: "stub-test-key-not-real",
  },
  stdio: "pipe",
  detached: true,
});
let serverLog = "";
server.stdout?.on("data", (d) => (serverLog += d));
server.stderr?.on("data", (d) => (serverLog += d));

async function waitReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("server did not start:\n" + serverLog);
}

const failures: string[] = [];
try {
  await waitReady();
  await fs.mkdir("test-results", { recursive: true });
  const browser = await chromium.launch();
  const viewports = [
    { name: "desktop-1440", width: 1440, height: 900 },
    { name: "laptop-1280", width: 1280, height: 800 },
    { name: "tablet-768", width: 768, height: 1024 },
    { name: "mobile-390", width: 390, height: 844 },
  ];
  for (const vp of viewports) {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(BASE, { waitUntil: "networkidle" });
    await page.getByRole("heading", { level: 1 }).waitFor();
    await page.waitForTimeout(4200); // auto-run simulator choreography
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    console.log(
      `${vp.name}: axe violations=${axe.violations.length}` +
      (axe.violations.length ? " [" + axe.violations.map((v) => v.id).join(", ") + "]" : "") +
      ` overflow=${overflow.scrollWidth}<=${overflow.innerWidth} consoleErrors=${errors.length}` +
      (errors.length ? " [" + errors.join(" | ") + "]" : ""),
    );
    if (axe.violations.length) {
      for (const v of axe.violations) {
        console.log(`  AXE ${v.id}: ${v.help} :: ${v.nodes.map((n) => n.target.join(" ")).join(" ; ")}`);
      }
      failures.push(`${vp.name}: ${axe.violations.length} axe violations`);
    }
    if (overflow.scrollWidth > overflow.innerWidth) failures.push(`${vp.name}: horizontal overflow`);
    if (errors.length) failures.push(`${vp.name}: console errors`);

    if (vp.name === "desktop-1440") {
      // Simulator: filled state, Reset clears, Run refills incl. amber row.
      const status = page.locator(".sim-status");
      if (!(await status.textContent())?.includes("3 High-Confidence Cited"))
        failures.push("simulator: auto-run did not reach 3 cited");
      await page.getByRole("button", { name: "Reset Sheet" }).click();
      await page.waitForTimeout(200);
      if (!(await status.textContent())?.includes("0 High-Confidence Cited"))
        failures.push("simulator: reset did not clear");
      await page.getByRole("button", { name: /Run Local Fill|Replay Local Fill/ }).click();
      await page.waitForTimeout(4200);
      const flaggedText = await page.locator("tr.flagged td.cell").textContent();
      if (!flaggedText?.includes("FLAGGED")) failures.push("simulator: amber row missing after run");
      console.log(`simulator: reset+run ok, flagged cell="${flaggedText?.trim()}"`);
      // Copy button
      await page.getByRole("button", { name: "Copy quickstart command" }).click();
      await page.waitForTimeout(300);
      const clip = await page.evaluate(() => navigator.clipboard.readText());
      console.log(`copy: clipboard="${clip.slice(0, 60)}…"`);
      if (!clip.includes("git clone https://github.com/Agentfield247/SecSheet.git"))
        failures.push("copy button did not copy clone command");
    }
    await page.screenshot({ path: `test-results/homepage-${vp.name}.png`, fullPage: false });
    await ctx.close();
  }

  // Studio regression at /studio with stubbed provider (suggestion panels).
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${BASE}/studio`, { waitUntil: "networkidle" });
  await page.getByText("SecSheet Review Studio").waitFor();
  await page.getByText("questions found").waitFor({ timeout: 60000 });
  const cards = await page.locator("article.card").count();
  // Sample route is deterministic mock by design; suggestions arrive via
  // upload with a provider configured (stubbed here). Upload the sample
  // workbook through the studio to verify suggestion panels render.
  await page.locator('input[type="file"]').setInputFiles(
    "examples/sample-workspace/Sample_Enterprise_Security_Questionnaire.xlsx",
  );
  await page.locator(".suggestion").first().waitFor({ timeout: 60000 });
  const suggestions = await page.locator(".suggestion").count();
  console.log(`studio: ${cards} cards, ${suggestions} suggestion panels, consoleErrors=${errors.length}`);
  if (cards !== 44) failures.push(`studio: expected 44 cards, got ${cards}`);
  if (suggestions < 1) failures.push("studio: no suggestion panels with stubbed provider");
  if (errors.length) failures.push("studio: console errors " + errors.join(" | "));
  await page.screenshot({ path: "test-results/studio-after-homepage.png" });
  await browser.close();
} finally {
  try { process.kill(-server.pid!, "SIGTERM"); } catch { server.kill("SIGTERM"); }
  stub.close();
}

if (failures.length) {
  console.error("FAILURES:\n- " + failures.join("\n- "));
  process.exitCode = 1;
} else {
  console.log("Homepage check passed: 4 viewports axe-clean, no overflow, no console errors, simulator+copy+studio verified.");
}
