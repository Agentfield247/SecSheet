/**
 * Sample fixtures (fictional data):
 *  - examples/sample-workspace/security-docs/Sample_SOC2_Report_2026.pdf
 *  - examples/sample-workspace/Sample_Enterprise_Security_Questionnaire.xlsx
 *
 * These are binary files, so they are generated locally rather than pushed
 * through text-only routes. `ensureSampleFixtures()` creates any that are
 * missing (used by the studio API routes); `npm run fixtures` forces a
 * regeneration via scripts/generate-fixtures.ts.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import ExcelJS from "exceljs";

export const SAMPLE_QUESTIONNAIRE = "Sample_Enterprise_Security_Questionnaire.xlsx";
export const SAMPLE_PDF = "Sample_SOC2_Report_2026.pdf";

export function samplePaths(root: string = process.cwd()) {
  const sampleDir = path.join(root, "examples/sample-workspace");
  const docsDir = path.join(sampleDir, "security-docs");
  return {
    sampleDir,
    docsDir,
    questionnaire: path.join(sampleDir, SAMPLE_QUESTIONNAIRE),
    pdf: path.join(docsDir, SAMPLE_PDF),
  };
}

const PAGES: { heading: string; body: string[] }[] = [
  {
    heading: "SOC 2 TYPE II REPORT OVERVIEW",
    body: [
      "Sample Company Inc. maintains a SOC 2 Type II report covering the Security, Availability, and Confidentiality trust services criteria for the period January 1, 2026 to June 30, 2026.",
      "An independent CPA firm audited the controls described in this report and issued an unqualified opinion with no exceptions noted.",
      "The production platform is hosted on Amazon Web Services (AWS) in the us-east-1 and eu-west-1 regions.",
      "An independent penetration test is performed annually by a third-party security firm, and critical findings are remediated within 30 days.",
    ],
  },
  {
    heading: "LOGICAL ACCESS CONTROLS",
    body: [
      "Multi-factor authentication (MFA) is enforced for all employees accessing production systems and internal tools.",
      "Single sign-on (SSO) via SAML 2.0 is supported for enterprise customers and is required for internal administrator accounts.",
      "Role-based access control (RBAC) limits production access to named engineering roles following the principle of least privilege.",
      "Access reviews are performed quarterly, and access for departing employees is revoked within 4 hours of termination.",
      "Passwords for customer accounts are hashed with bcrypt and are never stored in plaintext.",
      "Administrative access to production requires a hardware security key in addition to MFA.",
    ],
  },
  {
    heading: "DATA ENCRYPTION",
    body: [
      "All customer data is encrypted at rest using AES-256 encryption with keys managed in AWS KMS.",
      "Data in transit is encrypted using TLS 1.2 or higher for all external and internal service communication.",
      "Encryption keys are rotated automatically every 12 months by AWS KMS.",
      "Database backups are encrypted at rest with AES-256 before being stored in a separate AWS account.",
      "Customer data is logically separated by tenant identifiers enforced at the application and database layers.",
    ],
  },
  {
    heading: "BACKUP AND DISASTER RECOVERY",
    body: [
      "Automated database backups run daily and are retained for 35 days with point-in-time recovery enabled.",
      "Backups are stored in a geographically separate AWS region from the primary production environment.",
      "Restore tests are performed quarterly to verify backup integrity and recovery procedures.",
      "The recovery time objective (RTO) is 4 hours and the recovery point objective (RPO) is 1 hour.",
      "A documented disaster recovery plan is tested annually through a tabletop exercise.",
    ],
  },
  {
    heading: "INCIDENT RESPONSE",
    body: [
      "A documented incident response plan defines severity levels, escalation paths, and communication templates.",
      "Security incidents are triaged by an on-call engineer within 1 hour, 24 hours a day, 7 days a week.",
      "Customers are notified of a confirmed data breach within 72 hours of confirmation.",
      "Post-incident reviews are completed within 5 business days and corrective actions are tracked to closure.",
      "Centralized logging collects authentication, administrative, and API activity logs retained for 12 months.",
      "Anomaly detection alerts the security team to unusual login patterns and privilege escalation attempts.",
    ],
  },
  {
    heading: "DATA PROTECTION AND GDPR",
    body: [
      "The company complies with GDPR as a data processor and offers a data processing agreement (DPA) to all customers.",
      "Customer data is not sold to third parties and is never used for advertising.",
      "Data subject access and deletion requests are fulfilled within 30 days.",
      "Customer data is deleted within 30 days after contract termination, including from backups on the normal rotation cycle.",
      "A subprocessor list is published, and customers receive 30 days notice before a new subprocessor is added.",
    ],
  },
  {
    heading: "PHYSICAL AND ENVIRONMENTAL SECURITY",
    body: [
      "The company does not operate its own physical data centers; all production infrastructure runs in AWS facilities.",
      "No biometric access controls are used, because the company has no physical data center facilities of its own.",
      "Office access is controlled with badge readers, and visitors are escorted at all times.",
      "AWS data centers maintain SOC 2, ISO 27001, and PCI DSS certifications covering physical security controls.",
    ],
  },
  {
    heading: "CHANGE MANAGEMENT AND SDLC",
    body: [
      "All production code changes require peer review, automated tests, and approval before deployment.",
      "Dependencies are scanned weekly for known vulnerabilities, and critical vulnerabilities are patched within 7 days.",
      "Secrets are managed in AWS Secrets Manager and are never stored in source code repositories.",
      "Deployments are automated through a CI/CD pipeline with signed artifacts and one-click rollback.",
      "Employees complete security awareness training at onboarding and annually thereafter.",
      "Background checks are performed for all employees with access to customer data, where legally permitted.",
    ],
  },
];

function wrap(text: string, width = 88): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > width) { lines.push(cur.trim()); cur = w; }
    else cur += " " + w;
  }
  if (cur.trim()) lines.push(cur.trim());
  return lines;
}

async function makePdf(docsDir: string): Promise<void> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  PAGES.forEach((p, i) => {
    const page = doc.addPage([612, 792]);
    page.drawText("Sample Company Inc. — SOC 2 Type II Report 2026 (SAMPLE)", {
      x: 56, y: 740, size: 10, font, color: rgb(0.35, 0.35, 0.35),
    });
    page.drawText(p.heading, { x: 56, y: 706, size: 15, font: bold });
    let y = 672;
    for (const para of p.body) {
      for (const line of wrap(para)) {
        page.drawText(line, { x: 56, y, size: 11, font });
        y -= 16;
      }
      y -= 10;
    }
    page.drawText(`Page ${i + 1} of ${PAGES.length}`, {
      x: 56, y: 48, size: 9, font, color: rgb(0.45, 0.45, 0.45),
    });
  });
  await fs.mkdir(docsDir, { recursive: true });
  await fs.writeFile(path.join(docsDir, SAMPLE_PDF), await doc.save());
}

type Q = { q: string; dropdown?: boolean };
const SHEETS: { name: string; section: string; questions: Q[] }[] = [
  {
    name: "Access Control",
    section: "Section 1 — Access Control",
    questions: [
      { q: "Is multi-factor authentication (MFA) enforced for employees accessing production systems?", dropdown: true },
      { q: "Do you support single sign-on (SSO) via SAML for enterprise customers?", dropdown: true },
      { q: "Is role-based access control (RBAC) used to limit production access by least privilege?", dropdown: true },
      { q: "How often are access reviews performed for production systems?" },
      { q: "Within what timeframe is access revoked for departing employees?" },
      { q: "Are customer passwords hashed and never stored in plaintext?", dropdown: true },
      { q: "Do administrators require a hardware security key for production access?", dropdown: true },
      { q: "Are background checks performed for employees with access to customer data?", dropdown: true },
      { q: "Do employees complete security awareness training annually?", dropdown: true },
      { q: "Is vendor access to production systems time-limited and logged?", dropdown: true },
    ],
  },
  {
    name: "Data Encryption",
    section: "Section 2 — Data Encryption and Protection",
    questions: [
      { q: "Is customer data encrypted at rest using AES-256?", dropdown: true },
      { q: "Is data in transit encrypted with TLS 1.2 or higher?", dropdown: true },
      { q: "How often are encryption keys rotated in AWS KMS?" },
      { q: "Are database backups encrypted at rest before storage?", dropdown: true },
      { q: "Is customer data logically separated by tenant?", dropdown: true },
      { q: "Do you sell customer data to third parties?", dropdown: true },
      { q: "Is customer data deleted within 30 days after contract termination?", dropdown: true },
      { q: "Do you offer a GDPR data processing agreement (DPA)?", dropdown: true },
      { q: "Within what timeframe are data subject access and deletion requests fulfilled?" },
      { q: "Where is the production platform hosted and in which AWS regions?" },
    ],
  },
  {
    name: "Incident Response",
    section: "Section 3 — Incident Response and Availability",
    questions: [
      { q: "Do you maintain a documented incident response plan?", dropdown: true },
      { q: "How quickly are security incidents triaged by the on-call engineer?" },
      { q: "Are customers notified of a confirmed data breach within 72 hours?", dropdown: true },
      { q: "Are automated database backups performed daily and retained for 35 days?", dropdown: true },
      { q: "Are backups stored in a geographically separate region?", dropdown: true },
      { q: "How often are backup restore tests performed?" },
      { q: "What are your recovery time objective (RTO) and recovery point objective (RPO)?" },
      { q: "Is an independent penetration test performed annually?", dropdown: true },
      { q: "Do you hold a SOC 2 Type II report with an unqualified opinion?", dropdown: true },
      { q: "Are centralized activity logs retained for 12 months?", dropdown: true },
    ],
  },
  {
    name: "AI Governance",
    section: "Section 4 — AI Governance and Vendors",
    questions: [
      { q: "Is customer data used to train AI models?", dropdown: true },
      { q: "Do AI model providers operate under zero-retention agreements for prompts?", dropdown: true },
      { q: "Does a human review AI-generated outputs before they are sent to enterprise customers?", dropdown: true },
      { q: "Are subprocessors reviewed with a security questionnaire and SOC 2 report before onboarding?", dropdown: true },
      { q: "Are customers notified 30 days before a new subprocessor is added?", dropdown: true },
      { q: "Are dependencies scanned weekly for known vulnerabilities?", dropdown: true },
      { q: "Are secrets stored in a managed secrets vault and never committed to source control?", dropdown: true },
      { q: "Do all code changes require peer review and automated tests before merging?", dropdown: true },
    ],
  },
  {
    name: "Edge Cases",
    section: "Section 5 — Tricky and Unanswered Questions",
    questions: [
      { q: "Do you operate your own physical data centers with biometric access controls?", dropdown: true },
      { q: "Will you achieve FedRAMP High authorization by 2027 according to your roadmap?", dropdown: true },
      { q: "Do you accept unlimited liability and indemnify the buyer against all losses?", dropdown: true },
      { q: "Is customer data protected with post-quantum cryptography algorithms?", dropdown: true },
      { q: "Do you provide a dedicated on-site security guard at every customer location?", dropdown: true },
      { q: "What is the exact home address of your chief information security officer?" },
    ],
  },
];

async function makeWorkbook(sampleDir: string): Promise<number> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SecSheet sample fixtures";

  const instructions = wb.addWorksheet("Instructions");
  instructions.getColumn(1).width = 110;
  instructions.addRow(["Enterprise Security Questionnaire — Instructions"]);
  instructions.addRow(["Answer every question. Use the dropdown where provided. Add evidence in the Comments column. Do not modify the layout, formulas, or tab names."]);

  let total = 0;
  for (const sheet of SHEETS) {
    const ws = wb.addWorksheet(sheet.name);
    ws.columns = [
      { width: 8 }, { width: 78 }, { width: 18 }, { width: 52 },
    ];
    ws.mergeCells("A1:D1");
    const banner = ws.getCell("A1");
    banner.value = `Sample Enterprise Security Questionnaire — ${sheet.name}`;
    banner.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } };
    banner.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F3A5F" } };
    ws.mergeCells("A2:D2");
    ws.getCell("A2").value = sheet.section;
    ws.getCell("A2").font = { bold: true, italic: true };
    const header = ws.addRow(["#", "Question", "Answer", "Comments / Evidence"]);
    header.eachCell((c) => {
      c.font = { bold: true };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCE6F2" } };
    });
    sheet.questions.forEach((item, i) => {
      const row = ws.addRow([i + 1, item.q, "", ""]);
      row.getCell(2).alignment = { wrapText: true, vertical: "top" };
      row.height = 30;
      if (item.dropdown) {
        row.getCell(3).dataValidation = {
          type: "list",
          allowBlank: true,
          formulae: ['"Yes,No,N/A"'],
          showErrorMessage: true,
          errorTitle: "Pick from the list",
          error: "Please choose Yes, No, or N/A.",
        };
      }
      total++;
    });
  }

  const summary = wb.addWorksheet("Summary");
  summary.getColumn(1).width = 42;
  summary.getColumn(2).width = 16;
  summary.addRow(["Metric", "Value"]);
  summary.addRow(["Total questions", total]);
  summary.addRow(["Answered Yes (Access Control)", { formula: 'COUNTIF(\'Access Control\'!C4:C13,"Yes")' }]);
  summary.addRow(["Answered Yes (Data Encryption)", { formula: 'COUNTIF(\'Data Encryption\'!C4:C13,"Yes")' }]);
  summary.addRow(["Completion check", { formula: 'IF(B3+B4>0,"Started","Not started")' }]);

  await fs.mkdir(sampleDir, { recursive: true });
  await wb.xlsx.writeFile(path.join(sampleDir, SAMPLE_QUESTIONNAIRE));
  return total;
}

/** Regenerate both sample binaries unconditionally. Returns a summary. */
export async function generateSampleFixtures(root: string = process.cwd()): Promise<string> {
  const { sampleDir, docsDir } = samplePaths(root);
  await makePdf(docsDir);
  const total = await makeWorkbook(sampleDir);
  return `Fixtures written: ${PAGES.length}-page PDF, questionnaire with ${total} questions across ${SHEETS.length} tabs + Instructions + Summary.`;
}

async function exists(p: string): Promise<boolean> {
  try { await fs.access(p); return true; } catch { return false; }
}

/**
 * Create any missing sample binaries so a fresh clone (where the .xlsx/.pdf
 * may not have been pushed) works out of the box. No-op when both exist.
 */
export async function ensureSampleFixtures(root: string = process.cwd()): Promise<void> {
  const { sampleDir, docsDir, questionnaire, pdf } = samplePaths(root);
  if (!(await exists(pdf))) await makePdf(docsDir);
  if (!(await exists(questionnaire))) await makeWorkbook(sampleDir);
}
