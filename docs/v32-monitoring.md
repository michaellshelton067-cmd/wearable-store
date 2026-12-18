# V32 exact provider monitoring

The monitor view uses the canonical V30 reconciliation query and exposes aggregate counts only. The administration UI distinguishes exact draft catalog reconciliation from runtime readiness. Tests reject duplicate, missing, unexpected, or non-draft records and incomplete migration counts. Create the view as medusa_app only after the standard recovery migration and seed complete, grant the medusa_monitor role access only to this view, and verify it cannot read raw application tables or connect to the other two databases. Never enable publication or checkout as part of this workflow.

The existing V31 recovery deployment is running. No concurrent provider initialization is started by this change. No new infrastructure or subscription is needed.
