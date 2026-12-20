# Sample Company Security Policies

Sample documents for testing SecSheet. Replace with your real policies.

## AI Governance

Customer data is not used to train AI models. AI features call third-party model providers under zero-retention agreements, and prompts are not stored by the provider after the response is returned. A human reviews AI-generated outputs before they are sent to enterprise customers. The company maintains an inventory of AI systems and reviews AI vendors annually for data handling and security.

## Vendor Risk Management

All subprocessors are reviewed before onboarding, including a security questionnaire, SOC 2 report review, and data processing agreement. The subprocessor list is published and customers are notified at least 30 days before a new subprocessor is added. Critical vendors are reassessed annually. Vendor access to production systems is time-limited, approved by an engineering manager, and logged.

## Secure Software Development Lifecycle

All code changes require peer review and pass automated tests and static analysis before merging. Dependencies are scanned for known vulnerabilities weekly, and critical vulnerabilities are patched within 7 days. Secrets are stored in a managed secrets vault and are never committed to source control. Production deployments use signed artifacts and can be rolled back within 15 minutes.

## Privacy and GDPR

The company acts as a data processor for customer data and signs a data processing agreement with standard contractual clauses. Data subject requests are fulfilled within 30 days. Personal data is retained only for the duration of the contract and is deleted within 30 days after termination. A data protection officer is appointed and reachable at privacy@example.com.
