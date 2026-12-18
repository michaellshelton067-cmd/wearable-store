# Storefront editorial preview

With DRAFT_CATALOG_READ_ENABLED set to true, the internal editorial endpoint reads local drafts and media together with authenticated Payload pages. Configure PAYLOAD_INTERNAL_URL and PAYLOAD_READER_KEY on the admin. The CMS request has a 1.5 second timeout. If unavailable, the projection uses reviewed catalog drafts. Product pages retain bundled descriptions when neither source is ready.

The storefront caches this projection for up to 15 seconds per process. Only display text, source, finish ID, revision and selected artwork fields cross this boundary. Checkout prices always use separate current catalog reads. Pages stay no-index. Review notes are an internal workflow signal and do not grant publication rights.
