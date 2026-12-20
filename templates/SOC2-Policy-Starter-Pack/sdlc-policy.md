# Secure SDLC Policy — [Company Name]

> Starter template: adapt to controls you actually operate. Replace every
> `[bracketed placeholder]` or delete the line. Never claim a control you
> don't have.

Owner: [name/role] · Last reviewed: [date] · Review cadence: [annually]

## Code Review and Testing

All production code changes require peer review and [automated tests /
static analysis — list what CI really runs] before deployment. Direct
pushes to the production branch are [blocked by branch protection, if
true].

## Vulnerability Management

Dependencies are scanned [weekly] for known vulnerabilities. Critical
vulnerabilities are patched within [7 days]; [state your real SLA per
severity]. An independent penetration test is performed [annually] by a
third-party firm, and critical findings are remediated within [30 days].

## Secrets Management

Secrets are managed in [AWS Secrets Manager / managed vault] and are never
stored in source code repositories. [Secret scanning runs on every push,
if true.]

## Deployment and Change Management

Deployments are automated through a CI/CD pipeline with [signed artifacts
and one-click rollback, if true]. Production changes are logged and
attributable to an approver.

## People

Employees complete security awareness training at onboarding and
[annually] thereafter. Background checks are performed for employees with
access to customer data, where legally permitted. [Delete either sentence
if it is not yet true, and note the plan instead.]
