/**
 * Browser verification of the Review Studio (desktop 1440 + mobile 390):
 * sample loads, citations visible, inline edit works, export downloads a real
 * .xlsx reflecting the edit, zero console errors.
 * Usage: start the studio (npm run start), then `npx tsx scripts/browser-check.ts`
 */
import { chromium } from "playwright";
import ExcelJS from "exceljs";
import { promises as fs } from "node:fs";

const BASE = process.env.SECSHEET_URL ?? "http://localhost:3000";
const errors: string[] = [];
const browser = await chromium.launch();

async function check(name: string, width: number, height: number, screenshot: string) {
  const page = await browser.newPage({ viewport: { width, height }, acceptDownloads: true });
  page.on("console", (m) => { if (m.type() === "error") errors.push(`[${name}] ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`[${name}] ${e.message}`));
  await page.goto(`${BASE}/studio`, { waitUntil: "networkidle" });
  await page.getByText("SecSheet Review Studio").waitFor();
  await page.getByText("questions found").waitFor();
  const cards = await page.locator("article.card").count();
  const reviewBadges = await page.getByText("Review needed").count();
  const citations = await page.locator(".evidence .cite").count();
  console.log(`${name}: ${cards} question cards, ${reviewBadges} review badges, ${citations} citations`);
  if (cards !== 44) throw new Error(`${name}: expected 44 cards, got ${cards}`);
  if (reviewBadges !== 5) throw new Error(`${name}: expected 5 review badges, got ${reviewBadges}`);
  if (citations < 39) throw new Error(`${name}: expected >=39 citations, got ${citations}`);
  await page.screenshot({ path: screenshot, fullPage: false });
  return page;
}

await fs.mkdir("test-results", { recursive: true });
const desktop = await check("desktop-1440", 1440, 900, "test-results/studio-desktop.png");

// Inline edit: answer the first flagged dropdown (FedRAMP) as No, then export.
await desktop.getByRole("button", { name: /Needs my review/ }).click();
const flaggedSelects = desktop.locator("article.card select");
console.log(`desktop: ${await flaggedSelects.count()} flagged dropdowns in review filter`);
await flaggedSelects.first().selectOption("No");
await desktop.getByRole("button", { name: /All questions/ }).click();

const [download] = await Promise.all([
  desktop.waitForEvent("download"),
  desktop.getByRole("button", { name: /Export final/ }).click(),
]);
const dlPath = "test-results/exported.xlsx";
await download.saveAs(dlPath);
const wb = new ExcelJS.Workbook();
await wb.xlsx.readFile(dlPath);
const edge = wb.getWorksheet("Edge Cases")!;
const edited = edge.getCell("C5").value;
console.log(`export: downloaded ${download.suggestedFilename()}, edited FedRAMP cell = ${edited}`);
if (edited !== "No") throw new Error(`export did not reflect inline edit (got ${edited})`);
const access = wb.getWorksheet("Access Control")!;
if (access.getCell("C4").value !== "Yes") throw new Error("export lost the MFA Yes answer");

const mobile = await check("mobile-390", 390, 844, "test-results/studio-mobile.png");
await mobile.getByRole("button", { name: "Dark mode" }).click();
await mobile.screenshot({ path: "test-results/studio-mobile-dark.png" });

await browser.close();
if (errors.length) {
  console.error("Console errors:\n" + errors.join("\n"));
  process.exitCode = 1;
} else {
  console.log("Browser check passed: desktop + mobile, inline edit, export download, zero console errors.");
}
