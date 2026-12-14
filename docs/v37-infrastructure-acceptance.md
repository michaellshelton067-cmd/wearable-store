# V37 infrastructure acceptance

Release remains private and checkout disabled until explicit approval.

## Observed staging inventory
- Railway: private-storefront, draft-admin, PostgreSQL and Redis online at last inspection; single replicas.
- Secondary PostgreSQL configuration staged but not applied. Review ownership, purpose and backup before accepting.
- Neon staging branch ready; application connectivity and TLS still require validation.
- Medusa and Payload passed isolated CI but their hosted runtime location is not verified.

## Acceptance gates
- Verify deployed revisions against consolidated integration branch.
- Verify private provider health and authenticated service-to-service access.
- Verify TLS, least-privilege database roles, persistent volumes and restore procedure.
- Verify restart policies, alerts and rollback with no public exposure.
- Record evidence for each gate; CI success alone does not establish hosted readiness.
