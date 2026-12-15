# Runner feasibility on existing equipment

Assessment on 2026-12-15. The available Windows development host reported four logical CPUs, about 8 GiB RAM and a hypervisor present. No Docker or Podman CLI, Hyper-V management command, VM management service or existing Actions runner service was found. Hypervisor presence alone does not demonstrate an available isolated guest. The connected and provider workflows use Linux service containers. The checkout shares a Windows session with development credentials and databases. Do not register this session as a runner.

For now use local Node 22 tests and disposable services. No runner, VM or paid resource was provisioned. Repository workflows are unchanged. [Skipping push and pull request runs](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs) leaves required checks pending and cannot count as hosted acceptance.

## Candidate only if an existing spare Linux guest becomes available

1. Confirm capacity, repository eligibility and [billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions) before enrollment. Keep artifact and cache uploads off. Avoid hosted fallback and paid storage.
2. Use a clean disposable Linux VM with Node 22 and Docker inside the guest for the PostgreSQL and Redis service containers. No shared home directories, host Docker socket, staging credentials, production network or cloud metadata access. Deny access to other private services. Restrict outbound access to required GitHub and dependency endpoints.
3. Restrict the runner group to trusted workflows and this repository. Allow manual runs of reviewed commits only. Avoid untrusted PR code, write tokens, secrets, persisted checkout credentials and privilege escalation. Labels alone do not isolate jobs. Review [GitHub secure use](https://docs.github.com/en/actions/reference/security/secure-use).
4. Register an [ephemeral runner](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#ephemeral-runners-for-autoscaling) for a single job. Preserve redacted logs on existing private storage, verify deregistration and discard the entire guest after each job. A runner process restart alone cannot establish a clean guest.

No eligible guest or network isolation was verified. Keep PR 32 open and do not switch the workflows.
