# SOC 2 Policy Starter Pack

Free starter templates for the security policies buyers most often ask
about, from the [SecSheet](../../README.md) project (Fair-Source /
Source-Available, `FSL-1.1-Apache-2.0`).

## ⚠️ Read this first — honesty rule

These are **starting points, not your policies**. Adapt every line to
controls you **actually have in place**, delete anything you don't do, and
never claim a control you don't operate. A questionnaire answer — or a
policy — that overstates your controls is worse than a gap you disclose:
buyers check, auditors check, and a false statement can kill a deal or
create legal exposure. If a template says "MFA is enforced" and yours is
only "available", write "available" and go fix it.

Placeholders are marked like `[bracketed text]` — replace or delete every
one before sharing.

## What's inside

| File | Covers |
| --- | --- |
| [`encryption-policy.md`](encryption-policy.md) | Encryption at rest/in transit, key management, backups |
| [`access-control-policy.md`](access-control-policy.md) | MFA/SSO, RBAC, least privilege, access reviews, offboarding |
| [`incident-response-policy.md`](incident-response-policy.md) | Severity levels, triage, customer notification, post-incident review |
| [`sdlc-policy.md`](sdlc-policy.md) | Peer review, testing, dependency scanning, secrets, deployment |
| [`vendor-risk-policy.md`](vendor-risk-policy.md) | Subprocessor review, DPAs, change notification |

## How to use with SecSheet

1. Copy the templates you need into your `security-docs/` folder (or run
   `secsheet init`, which scaffolds similar starters).
2. Rewrite each one to match your real controls, with real numbers
   (retention days, notification hours, review cadence) — specific,
   verifiable statements are what questionnaire answers get cited from.
3. Keep headings (`## Section Name`) intact where you can: SecSheet cites
   the section heading in every answer, e.g.
   `[access-control-policy.md — Multi-Factor Authentication]`.
4. Run `secsheet index ./security-docs`, then fill a questionnaire. Any
   question your policies don't actually cover will be flagged amber for
   your review instead of answered with invented text — treat that list as
   your policy-gap backlog.

## License

These templates are part of SecSheet and are Fair-Source / Source-Available
under `FSL-1.1-Apache-2.0` (see [`LICENSE`](../../LICENSE) and
[`COMMERCIAL_POLICY.md`](../../COMMERCIAL_POLICY.md)). Using them
internally at your company — including adapted versions — is a permitted
use.
