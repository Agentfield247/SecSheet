# Encryption Policy — [Company Name]

> Starter template: adapt to controls you actually operate. Replace every
> `[bracketed placeholder]` or delete the line. Never claim a control you
> don't have.

Owner: [name/role] · Last reviewed: [date] · Review cadence: [annually]

## Encryption at Rest

All customer data is encrypted at rest using [AES-256] with keys managed in
[AWS KMS / GCP KMS / Azure Key Vault]. [Databases, object storage, and
backups are all covered — list any exceptions honestly.]

## Encryption in Transit

Data in transit is encrypted using TLS [1.2 or higher] for all external
communication [and internal service-to-service communication, if true].
[State whether older TLS versions are disabled.]

## Key Management

Encryption keys are rotated [automatically every 12 months / on your real
cadence] by [key management service]. Access to key administration is
limited to [named roles] and is logged.

## Backups

Database backups are encrypted at rest with [AES-256] before storage and
are kept in [a separate account/region]. Backup retention is [35 days],
with point-in-time recovery [enabled/not enabled].

## Passwords and Secrets

Customer passwords are hashed with [bcrypt/argon2/scrypt] and are never
stored in plaintext. Application secrets are stored in [managed secrets
vault] and are never committed to source control.

## Tenant Separation

Customer data is logically separated by [tenant identifiers enforced at the
application and database layers / describe your real mechanism].
