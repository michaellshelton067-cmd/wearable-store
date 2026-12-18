# Editorial CMS handoff

The authenticated admin uses GET /api/admin/editorial/sync-preview to compare revisioned drafts with the reader-scoped Payload snapshot. POST to the same path accepts an editor-supplied snapshot for offline review. Both are previews. Complete reviewed drafts can be proposed for creation. Differences require manual review and neither endpoint overwrites CMS records.

For the private storefront, the admin joins the six catalog finishes to Payload pages by pageId. A nonblank title, description and review note are required to show text. Agreement or a CMS-only reviewed record selects the CMS text. A reviewed local draft takes priority during a conflict. Review notes and keywords stay private. Media remains tied to the finish even when neither text source has been reviewed.
