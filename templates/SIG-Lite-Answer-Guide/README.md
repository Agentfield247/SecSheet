# SIG-Lite-Style Answer Guide

A practical guide to preparing evidence for SIG-Lite-style vendor security
questionnaires, from the [SecSheet](../../README.md) project (Fair-Source /
Source-Available, `FSL-1.1-Apache-2.0`).

> **About the source material:** SIG (Standardized Information Gathering)
> is a questionnaire framework maintained by Shared Assessments. This guide
> does **not** reproduce SIG question text. It describes common question
> *themes* in our own words and the evidence buyers typically expect, so
> you can prepare before a questionnaire lands. Always answer the actual
> questionnaire you were sent, as written.

## The core idea

Most questionnaire questions reduce to: *"Do you do X, and where is it
written down?"* The fastest way to answer 100+ rows is to have the
evidence in one place **before** the spreadsheet arrives:

1. Your SOC 2 report (or ISO 27001 certificate + Statement of
   Applicability), penetration test summary, and DPA.
2. Short, specific policy documents (see the
   [SOC 2 Policy Starter Pack](../SOC2-Policy-Starter-Pack/README.md)).
3. A subprocessor list with a change-notification commitment.

Then a tool like SecSheet can answer each row from that evidence with a
page/section citation — and flag the rows your evidence doesn't cover,
instead of guessing.

## How to use this guide

- [`evidence-map.md`](evidence-map.md) maps each common theme to: what
  buyers are really asking, the evidence to gather, where it usually lives,
  and how a grounded answer cites it.
- Work down the map and check you can point to a document for every theme.
  Every theme you can't evidence is either a control to build, a policy to
  write, or an honest "No / Partial, here's our plan" answer.
- **Never claim a control you don't have.** A disclosed gap with a
  remediation plan routinely passes reviews; a fabricated "Yes" that an
  auditor contradicts does not.

## License

Part of SecSheet, Fair-Source / Source-Available under
`FSL-1.1-Apache-2.0` (see [`LICENSE`](../../LICENSE)). Internal use at
your company is a permitted use.
