# Sample workspace

Realistic test fixtures for SecSheet. Everything here is fictional sample data.

- `security-docs/Sample_SOC2_Report_2026.pdf` — multi-page sample SOC 2 / security policy PDF with page-level sections.
- `security-docs/security-policies.md` — sample AI governance, vendor risk, SDLC, and privacy policies.
- `Sample_Enterprise_Security_Questionnaire.xlsx` — multi-tab buyer questionnaire (44 questions) with Yes/No/N/A dropdowns, merged section headers, an instructions tab, and a summary tab with formulas.

Regenerate with `npm run fixtures`. Try the full pipeline:

```bash
npm run cli -- index examples/sample-workspace/security-docs
npm run cli -- fill examples/sample-workspace/Sample_Enterprise_Security_Questionnaire.xlsx --out completed.xlsx
```
