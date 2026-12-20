# Access Control Policy — [Company Name]

> Starter template: adapt to controls you actually operate. Replace every
> `[bracketed placeholder]` or delete the line. Never claim a control you
> don't have.

Owner: [name/role] · Last reviewed: [date] · Review cadence: [annually]

## Multi-Factor Authentication

Multi-factor authentication (MFA) is [enforced / available — say which] for
all employees accessing production systems and internal tools.
[Administrative access additionally requires a hardware security key, if
true.]

## Single Sign-On

Single sign-on (SSO) via SAML [2.0] is [supported for enterprise customers
/ on our roadmap — say which] and is [required for internal administrator
accounts, if true].

## Role-Based Access Control

Role-based access control (RBAC) limits production access to named roles
following the principle of least privilege. Access is granted on a
need-to-know basis and approved by [role].

## Access Reviews

Access reviews for production systems are performed [quarterly] by
[owner]. Stale or excessive access found in a review is removed within
[timeframe].

## Offboarding

Access for departing employees is revoked within [4 hours] of termination,
covering [identity provider, cloud accounts, code hosting, SaaS tools —
list what your checklist really covers].

## Vendor Access

Vendor access to production systems is time-limited, approved by
[role], and logged. [Delete if you grant no vendor production access, and
say so explicitly instead.]
