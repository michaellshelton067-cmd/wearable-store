-- Defense-in-depth for the private application schema.
-- Runtime connections must use a non-superuser, non-BYPASSRLS role and set
-- app.actor_role=service at connection startup. The API never exposes SQL access.
DO $security$
DECLARE target record;
BEGIN
  FOR target IN SELECT tablename FROM pg_tables WHERE schemaname='wearable_draft' LOOP
    EXECUTE format('ALTER TABLE wearable_draft.%I ENABLE ROW LEVEL SECURITY',target.tablename);
    EXECUTE format('ALTER TABLE wearable_draft.%I FORCE ROW LEVEL SECURITY',target.tablename);
    EXECUTE format('DROP POLICY IF EXISTS wearable_service_only ON wearable_draft.%I',target.tablename);
    EXECUTE format(
      'CREATE POLICY wearable_service_only ON wearable_draft.%I FOR ALL '||
      'USING (current_setting(''app.actor_role'',true) = ''service'') '||
      'WITH CHECK (current_setting(''app.actor_role'',true) = ''service'')',
      target.tablename
    );
  END LOOP;
END
$security$;
