# Evidence Map: Common Questionnaire Themes

Themes below are paraphrased in our own words — this is not SIG
questionnaire text. For each theme: what the buyer is really asking, the
evidence to gather, and how a grounded, cited answer looks when SecSheet
fills the row from your documents.

## 1. Access control (MFA, SSO, RBAC, reviews, offboarding)

- **Buyer is asking:** Can the wrong person get into production or customer
  data, and would you notice?
- **Evidence to gather:** Access control policy with real specifics — MFA
  enforced vs. available, SSO protocol, review cadence, offboarding SLA
  in hours. SOC 2 logical-access section if you have one.
- **Cited answer looks like:** `Yes` in the dropdown; Comments:
  `[SOC2_Report_2026.pdf, p. 2 — LOGICAL ACCESS CONTROLS]` + the verbatim
  sentence. Vague policy wording ("access is controlled appropriately")
  produces weak citations — write numbers.

## 2. Encryption (at rest, in transit, keys, backups)

- **Buyer is asking:** If storage or traffic is intercepted, is data
  readable?
- **Evidence to gather:** Encryption policy naming algorithm (e.g.
  AES-256), TLS floor (e.g. 1.2+), key manager and rotation cadence,
  backup encryption, tenant separation mechanism.
- **Cited answer looks like:** `Yes` + citation to the encryption section;
  free-text rows (e.g. "how often are keys rotated?") answered with the
  exact sentence from your policy.

## 3. Incident response and breach notification

- **Buyer is asking:** When something goes wrong, how fast do you react
  and when do we hear about it?
- **Evidence to gather:** IR plan summary: triage SLA, coverage hours
  (only claim 24/7 if the rota is real), breach-notification window,
  post-incident review practice, log retention.
- **Cited answer looks like:** Specific hours/days quoted from the policy,
  not "promptly". If your contract promises a shorter window than your
  policy, reconcile them before answering.

## 4. Availability, backup, and disaster recovery

- **Buyer is asking:** Can you lose or lock up our data?
- **Evidence to gather:** Backup frequency/retention, geographic
  separation, restore-test cadence, RTO/RPO you have actually tested.
- **Cited answer looks like:** Numbers with citations. Untested RTO/RPO
  claims are a common audit finding — publish only what you've exercised.

## 5. Change management and SDLC

- **Buyer is asking:** Can bad or malicious code reach production
  unreviewed?
- **Evidence to gather:** SDLC policy: peer review, CI checks, dependency
  scanning cadence + patch SLAs, secrets management, deployment/rollback,
  penetration test frequency and remediation window.
- **Cited answer looks like:** `Yes` + section citation per control; pen
  test rows cite the report summary, not the full report.

## 6. Data protection and privacy (GDPR, DPA, deletion, subprocessors)

- **Buyer is asking:** What do you do with our data, who else touches it,
  and how do we get it back/deleted?
- **Evidence to gather:** DPA, subprocessor list + change-notice period,
  data-subject-request SLA, post-termination deletion window, "we do not
  sell data" statement if true.
- **Cited answer looks like:** Policy/DPA citations with day counts.
  Roadmap commitments ("will support X region next year") should be
  flagged for a human, not auto-answered — SecSheet does this by design.

## 7. AI governance (training data, retention, human review)

- **Buyer is asking:** Does our data train someone's model, and who is
  accountable for AI output?
- **Evidence to gather:** AI policy: training-data stance, model-provider
  retention terms, human review of outputs, AI vendor inventory/review.
  If you use no AI, an explicit statement of that is itself evidence.
- **Cited answer looks like:** `No` (not used for training) with the
  policy sentence quoted. Silence in your docs = amber flag, correctly.

## 8. Physical and environmental security

- **Buyer is asking:** Who can physically touch the machines?
- **Evidence to gather:** If you run on a hyperscaler, say so and point to
  the provider's certifications (SOC 2 / ISO 27001 / PCI DSS for their
  facilities) plus your office access controls. Don't claim data-center
  controls you don't operate.
- **Cited answer looks like:** `N/A — no company-operated data centers;
  production runs in [provider] facilities` with citation, rather than a
  bare `Yes` to biometric-access questions.

## 9. People (training, background checks)

- **Buyer is asking:** Are the humans trustworthy and trained?
- **Evidence to gather:** Training cadence, background-check scope ("where
  legally permitted" is the honest qualifier), confidentiality agreements.
- **Cited answer looks like:** Policy citations; partial coverage answered
  as partial with the plan, not rounded up to Yes.

## 10. Questions you should never auto-answer

Some rows are not evidence questions at all: future roadmap commitments
(certifications by a date), legal terms (unlimited liability, indemnities),
and personal data requests (an officer's home address). A trustworthy
workflow flags these for a human decision instead of drafting an answer.
SecSheet flags them amber with a note explaining what to verify; keep
that behaviour in any tool or process you use.

## Preparing your evidence folder

1. One folder: SOC 2 report PDF, pen test summary, DPA, subprocessor list,
   and short policies per theme above (start from the
   [SOC 2 Policy Starter Pack](../SOC2-Policy-Starter-Pack/README.md)).
2. Specifics over adjectives: every "regularly/promptly/appropriately" is
   a citation that won't convince a reviewer. Replace with cadences and
   SLAs you actually meet.
3. Headings matter: clear `## Section` headings become the citation labels
   buyers see in the Comments column.
4. Run the questionnaire through SecSheet, then spend your human time only
   on the amber flags — those are your real gaps and judgment calls.
