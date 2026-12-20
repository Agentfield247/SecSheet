# Incident Response Policy — [Company Name]

> Starter template: adapt to controls you actually operate. Replace every
> `[bracketed placeholder]` or delete the line. Never claim a control you
> don't have.

Owner: [name/role] · Last reviewed: [date] · Review cadence: [annually]

## Incident Response Plan

A documented incident response plan defines severity levels, escalation
paths, roles, and communication templates. The plan is tested [annually
through a tabletop exercise, if true].

## Detection and Triage

Security incidents are triaged by [an on-call engineer] within [1 hour],
[24 hours a day, 7 days a week — only if your rota really covers this].
Centralized logging collects [authentication, administrative, and API
activity] logs, retained for [12 months]. [Anomaly detection alerts on
unusual login patterns and privilege escalation, if true.]

## Customer Notification

Customers are notified of a confirmed data breach within [72 hours] of
confirmation, via [email to account admins / status page / your real
channel]. [Note any contractual or regulatory notification duties that
apply to you.]

## Post-Incident Review

Post-incident reviews are completed within [5 business days] and
corrective actions are tracked to closure with named owners.

## Backup and Disaster Recovery

Automated database backups run [daily] and are retained for [35 days],
stored in [a geographically separate region]. Restore tests are performed
[quarterly]. The recovery time objective (RTO) is [4 hours] and the
recovery point objective (RPO) is [1 hour] — only publish objectives you
have actually tested against.
