# SecSheet

<img src="public/logo.svg" alt="SecSheet logo — citation brackets framing sheet lines and a check" width="72" height="72" />

**Fill buyer security questionnaires locally from your own SOC 2 report and
policy documents — with exact page/section citations, confidence flags, and
the buyer's spreadsheet layout left exactly as they sent it.**

Enterprise buyers send 100–300 row Excel questionnaires. Answering them by
hand takes founders days; pasting your SOC 2 report into a cloud chatbot
fails your own trust review. SecSheet runs on your machine: it indexes your
documents locally, answers each question only from evidence it can cite, and
flags anything it cannot prove in amber for your review instead of inventing
a control you don't have.

```
$ npm run cli -- index examples/sample-workspace/security-docs
Indexed 13 chunks from 2 document(s): Sample_SOC2_Report_2026.pdf, security-policies.md
Local index saved to .secsheet/index.json (nothing was uploaded).

$ npm run cli -- fill examples/sample-workspace/Sample_Enterprise_Security_Questionnaire.xlsx --out completed.xlsx
Answering with provider "mock" from 13 local evidence chunks…
  [████████████████████████████] 44/44 questions
Done: 44 questions, 39 high-confidence, 5 flagged amber for your review.
  Workbook:    completed.xlsx
  Audit trail: completed-audit-trail.md
```

Every answer carries its source, e.g.
`[Sample_SOC2_Report_2026.pdf, p. 2 — LOGICAL ACCESS CONTROLS]` plus the
verbatim evidence quote, written into the questionnaire's Comments column.

## Homepage

The product homepage (`app/page.tsx`, Obsidian Security Ledger design) is built
for deployment at https://secsheet.ayofe.space. Locally it serves at
`http://localhost:3000/`; the Local Review Studio lives at
`http://localhost:3000/studio`.

**Public-site guard:** on the public deployment the studio and its
upload/export APIs must not be reachable. They return 404 automatically
on Vercel, or on any host with `SECSHEET_PUBLIC_SITE=1` set. Locally
neither applies, so the studio works exactly as before.

## Quickstart

Requires Node.js 20+.

```bash
git clone https://github.com/Agentfield247/SecSheet.git
cd SecSheet
npm install

# 1. Scaffold starter policy templates (or drop in your real SOC 2 + policies)
npm run cli -- init

# 2. Index your documents locally (PDF, DOCX, Markdown, text)
npm run cli -- index ./security-docs

# 3. Fill a questionnaire (.xlsx or .csv), preserving its exact layout
npm run cli -- fill buyer-questionnaire.xlsx --out completed.xlsx

# 4. Or review answers in the local studio before exporting
npm run build && npm run cli -- studio   # http://localhost:3000/studio
```

Try it with zero setup using the bundled sample workspace (fictional data).
The sample PDF/questionnaire are binary files generated locally — if they
are missing from your clone, the studio creates them automatically on first
use, or run `npm run fixtures` to generate them yourself:

```bash
npm run fixtures   # only needed if the sample .pdf/.xlsx are missing
npm run cli -- index examples/sample-workspace/security-docs
npm run cli -- fill examples/sample-workspace/Sample_Enterprise_Security_Questionnaire.xlsx --out completed.xlsx
npm run verify -- completed.xlsx   # proves tabs/formulas/merges/dropdowns survived
```

## How it works

```
security-docs/ (SOC 2 PDF, policies)        buyer-questionnaire.xlsx
        │                                            │
        ▼                                            ▼
 parser.ts ── page/section chunks          detector.ts ── header row,
        │                                  question/answer/comments columns,
        ▼                                  dropdown validations, merged
 retriever.ts ── BM25 + TF-IDF             section headers, formula cells
        │    hybrid, top-5 evidence                  │
        └──────────────┬─────────────────────────────┘
                       ▼
        responder.ts ── grounded answer + confidence
                       + citation + verbatim quote,
                       or amber "needs human review"
                       │
                       ▼
        writer.ts ── surgical write into the exact
                     answer cells; citations in Comments;
                     amber #FEF3C7 + Excel note on flags
                       │
                       ▼
        completed.xlsx  +  completed-audit-trail.md
```

- **Format-preserving Excel.** Answers go into the exact target cells of the
  original workbook. Tabs, formulas, merged headers, fonts, and
  `Yes/No/N/A` dropdown validations survive untouched (verified
  programmatically — see `scripts/verify-output.ts`).
- **Anti-hallucination by construction.** The default engine is
  deterministic and extractive: it can only answer from retrieved evidence.
  Missing evidence, ambiguous documents, future-roadmap questions, and
  legal/indemnity asks are flagged for a human — never fabricated. A
  dropdown cell is left blank rather than filled with an invalid value.
- **Local Review Studio.** A Next.js UI on `localhost:3000/studio` showing every
  question beside its answer, confidence badge, citation, and quote, with
  inline editing and one-click export of the final `.xlsx`. Upload your own
  questionnaire to fill it against your local index.

## Privacy

- **100% local by default.** Indexing, retrieval, and Excel parsing run on
  your machine. The index is a JSON file in `.secsheet/`. No telemetry, no
  account, no cloud.
- **Optional AI, your choice.** Set `SECSHEET_PROVIDER` in `.env` to use a
  fully local **Ollama** model, or bring your own key for **OpenAI,
  Anthropic, Groq, or Gemini** (see `.env.example`). Only the retrieved
  evidence chunks for each question are sent, only to the provider you
  configure. Model output is schema-validated; unreadable or
  off-dropdown answers are discarded and flagged, never shown raw.
- The deterministic guards run before any model call: evidence-free or
  legal/roadmap questions never get an invented answer — at most an
  AI suggestion beside the blank answer (below).

## When does AI answer?

Evidence first, AI second — and AI answers are always flagged.

- **High-confidence Yes/No** answers with strong proof in your documents
  are answered by the built-in evidence engine only. The model is not
  called at all, even if you configured one.
- **AI helps only where wording or judgement matters:** medium-confidence
  answers and descriptive/free-text answers. It still sees only the
  retrieved evidence chunks, and its output is validated (structure,
  dropdown values, citation/quote grounding) before use.
- **Every AI-written answer is flagged** `AI-ANSWERED (<provider>) —
  please check before sending:` in the spreadsheet Comments column and
  cell note, in CSV comments, in the audit trail (with a summary count),
  and with an "AI answered" badge in the Review Studio. Amber fill stays
  reserved for answers a human must write themselves.
- **Flagged questions never get an AI answer:** missing-evidence,
  ambiguous, future-roadmap, and legal/indemnity questions stay blank
  and amber. With a provider configured they may carry an AI
  *suggestion* instead (next section).
- AI is optional and bring-your-own: local **Ollama** (fully offline) or
  your own **OpenAI / Anthropic / Groq / Gemini** key. With no provider
  configured, SecSheet answers from evidence alone and nothing leaves
  your machine.

## AI suggestions for flagged questions

Some questions your documents can't answer: legal commitments, future
plans, missing evidence, or documents that seem to conflict. Those answers
stay **blank and amber** — SecSheet never invents them. If you configured
an AI provider, SecSheet adds a clearly labelled **AI suggestion** beside
the blank answer: plain-English guidance, conditional draft wording
("only use this if it is true"), and a checklist of what to verify. Legal
suggestions explain what the buyer is asking and say plainly that they are
not legal advice; future-plans suggestions draft your options without
inventing dates.

- A suggestion is **never written into the workbook or CSV automatically**.
  In CLI fills it appears only in the audit trail.
- In the Review Studio you can **Accept**, **Edit**, or **Reject** it.
  Accepting (or saving an edit) requires ticking "I verified this is
  true" first, and dropdown cells still need a valid dropdown value.
- The export records that the answer began as an AI suggestion verified
  by you. Rejected or undecided suggestions leave no trace in the workbook.
- With no provider configured, there are no suggestions — flagged
  questions behave exactly as before.

## Commands

| Command | What it does |
| --- | --- |
| `secsheet init` | Scaffold `./security-docs/` with starter policy templates + `.env.example` |
| `secsheet index ./security-docs` | Parse + index local documents with page/section metadata |
| `secsheet fill q.xlsx --out completed.xlsx` | Fill a questionnaire; writes workbook + audit trail (`--docs`, `--studio` flags supported) |
| `secsheet studio` | Launch the local Review Studio at http://localhost:3000/studio |

Run them via `npm run cli -- <command>` from a clone, or `npx tsx bin/secsheet.ts <command>`.

## Development

```bash
npm test          # 24 unit/integration tests (parser, retriever, responder, detector, writer, CSV)
npm run typecheck # tsc --noEmit
npm run build     # Next.js production build
npm run fixtures  # regenerate the sample PDF + questionnaire
```

## License — Fair-Source

SecSheet is **Fair-Source / Source-Available** software under the
**Functional Source License, Version 1.1, Apache 2.0 Future License
(`FSL-1.1-Apache-2.0`)** — not OSI open source, and we say so plainly.

- ✅ **Permitted:** internal use at any company for your own security
  questionnaires, personal use, internal forks and modifications,
  non-commercial education/research, and professional services for a
  licensee using SecSheet.
- ❌ **Prohibited (Competing Use):** offering SecSheet to third parties as a
  hosted service, SaaS, or commercial product that substitutes for it or
  offers substantially similar functionality.
- Each release converts to the **Apache License 2.0** two years after it is
  made available.

Copyright 2026 Muhammed Bamidele (Agentfield247). See `LICENSE` for the full text
and [`COMMERCIAL_POLICY.md`](COMMERCIAL_POLICY.md) for a plain-English
summary, including how to ask about commercial/OEM licensing or SecSheet Pro.

Free resources in this repo: [`templates/SOC2-Policy-Starter-Pack/`](templates/SOC2-Policy-Starter-Pack/README.md)
and [`templates/SIG-Lite-Answer-Guide/`](templates/SIG-Lite-Answer-Guide/README.md).
Launch notes live in [`marketing/LAUNCH_PLAYBOOK.md`](marketing/LAUNCH_PLAYBOOK.md).

## Roadmap

- Hosted **SecSheet Pro** (paid): live sync with compliance platforms
  (e.g. Vanta/Drata/Secureframe) and Confluence/Notion, an NDA-gated trust
  center, multi-seat approval workflows, answer-freshness alerts, and
  portal autofill. The local tool stays free for internal use.
- Optional local embedding model to complement BM25/TF-IDF retrieval
  (interface already in `retriever.ts`).
- More questionnaire formats (portal exports, Word questionnaires).
