import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareDraftSchema} from '../src/postgres-drafts.mjs';

const tables=["variants","audit","editorial","product_media","editorial_audit","payment_credentials","payment_history","customers","customer_events","gateway_runtime","gateway_revisions","manual_method_versions","manual_choices","payment_operations_log","product_identity","variant_identity","editorial_identity","product_proposal","product_history","product_creation","variant_proposal_key","stock_observation","product_route","product_route_event","product_batch","product_release","product_checks","editorial_exception","product_inspection","product_presets","product_adjustment","product_edit_request","product_search_observation","category_event","product_route_failure","payment_staff_events","payment_disputes","provider_payouts","provider_entries","payment_checks","payment_acknowledgements","manual_receipts"].map(relname=>({relname,relrowsecurity:true,relforcerowsecurity:true,service_policy:true}));

test('production startup verifies schema and RLS without executing migrations',async()=>{
 const calls=[];
 const pool={query:async sql=>{
  calls.push(sql);
  if(sql.includes('pg_roles'))return {rows:[{rolsuper:false,rolbypassrls:false}]};
  if(sql.includes('pg_class'))return {rows:tables,rowCount:tables.length};
  throw Error('Unexpected query during production startup: '+sql);
 }};
 await prepareDraftSchema(pool,{production:true});
 assert.equal(calls.length,2);
 assert.ok(calls.every(sql=>/^SELECT/i.test(sql.trim())));
});

test('production startup fails closed when the schema or RLS is incomplete',async()=>{
 const pool={query:async sql=>sql.includes('pg_roles')?{rows:[{rolsuper:false,rolbypassrls:false}]}:{rows:[],rowCount:0}};
 await assert.rejects(prepareDraftSchema(pool,{production:true}),/schema is incomplete/);
});
