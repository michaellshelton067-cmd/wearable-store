# V17 provider release preparation
V16 verified Payload against an isolated temporary database, including migrations, Next.js build, startup and anonymous-access denial. The Medusa compiler reported TS7006 on the draft seed reconciliation callback. V17 types that callback and reruns the full provider tests.

Successful CI jobs now retain dependency lockfiles and the generated Payload migration sources as private candidate artifacts. Download, inspect and commit the exact tested files before using them in a hosted release. A successful build does not authorize a cloud database migration. The release must use reviewed migrations and locked dependencies, not generate new schemas or silently resolve new versions during a deployment.

## Railway resource capacity
The current free-plan resource limit was reached while staging a second dedicated PostgreSQL service. The one new database is staged only; existing draft-admin, private-storefront, PostgreSQL and Redis remain operational. Do not apply the pending database patch or upgrade billing automatically. Choose an adequate capacity plan or review a deliberate service-consolidation architecture before provisioning Medusa and Payload. Do not reuse the existing catalog's privileged database URL for either provider.

## Release gates
1. Both provider runtime jobs pass on the same commit.
2. Review and commit lockfiles and Payload migration source.
3. Confirm isolated databases and non-public service networking.
4. Configure independent secrets directly in the hosting dashboard.
5. Run reviewed migrations, verify provider readiness, seed draft-only products, and confirm 48 unique SKUs.
6. Verify CMS reader permissions and denial of unauthorized requests.
7. Enable read-only provider status checks in the administration API. Do not publish products or enable checkout.
