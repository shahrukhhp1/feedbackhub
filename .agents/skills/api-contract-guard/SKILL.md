---
name: api-contract-guard
description: Protect deployed API request and response contracts. Use when implementing or reviewing changes that could reach existing API consumers through routes, schemas, shared logic, or database changes.
---

# Deployed API compatibility

Treat each deployed endpoint as a contract with clients that may stay on older versions indefinitely. Follow the repository's API protection rules and database approval requirements.

1. Find the affected endpoints and consumers. Trace changes through request validation, authorization, shared services, repositories, migrations, serializers, error handling, and response headers. Compare against the deployed baseline when available. Use the review base or pre-change code when the deployed revision is unknown, and report that limitation. Cross-check specifications, protected tests, and known client call sites.
2. Compare the wire contract. Cover HTTP method and path, authentication, request parameters and body, field names and types, requiredness, nullability, defaults, accepted values, status codes, response fields and headers, and error envelopes. Also check observable behavior such as eligibility, ordering, pagination, cursors, and retry semantics. An extra response field or a newly accepted request value is still a contract change and requires approval.
3. Require explicit developer approval before making a contract change. Identify the endpoints, the exact before and after behavior, which deployed clients could be affected, and how existing versions can stay compatible. An admin feature, refactor, or migration request alone does not approve an API contract change. If approval is pending, preserve the contract and continue work that does not depend on the change.
4. Verify preservation using existing protected tests and offline before-and-after checks with mocks or synthetic fixtures, subject to repo rules. Exercise representative success, invalid-input, auth-failure, empty-result, and error cases where relevant. Compare serialized HTTP results and validation behavior. Preserve existing fixtures, assertions, snapshots, and specs unless the developer explicitly approves changes to their expectations.
5. For an approved change, keep existing client versions working where feasible through an opt-in or versioned contract. Record the approval scope, changed endpoints, tests run, and any compatibility behavior that remains unverified. In a review, flag an unapproved contract change as a finding and cite the affected code path.
