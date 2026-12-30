import {publishedProduct} from './product-publication.mjs';
import {productWorkspace} from './product-workspace.mjs';
import {staffGuard} from './payment-staff.mjs';
import {paymentOperations} from './payment-operations.mjs';
import {manualOverview,saveManual} from './manual-methods.mjs';
import {customerStore} from './admin-customers.mjs';
import {refundAdmin} from './refund-admin.mjs';
import {transactionAdmin} from './transaction-admin.mjs';
import {providerReport} from './provider-report.mjs';
import {sandboxReport} from './sandbox-payment-ledger.mjs';
import {paymentAdmin} from './payment-admin.mjs';
import {postgresMedia} from './product-media.mjs';
import {readFile} from 'node:fs/promises';
import {catalog} from './commerce.mjs';
import {products,productPath,validGtin} from './catalog-intelligence.mjs';
const variantKeys=['gtin','stock_quantity','retail_price_cents','supplier_cost_cents','source_note'];
const editorialLimits={title:120,description:320,keyword:120,review_note:1000};
function selectKeys(patch,allowed){
 if(!patch||typeof patch!=='object'||Array.isArray(patch)||!Number.isSafeInteger(patch.revision)||patch.revision<0)throw Error('Expected revision is required');
 if(Object.keys(patch).some(k=>k!=='revision'&&!allowed.includes(k)))throw Error('Unknown or immutable field');
 const keys=allowed.filter(k=>Object.hasOwn(patch,k));if(!keys.length)throw Error('No changes supplied');return keys;
}
export async function transaction(pool,fn){
 const client=await pool.connect();
 try{await client.query('BEGIN');const out=await fn(client);await client.query('COMMIT');return out;}
 catch(e){try{await client.query('ROLLBACK');}catch{ /* preserve original error */ }throw e;}
 finally{client.release();}
}
export async function initializeDraftSchema(pool){
 const ddl=await readFile(new URL('../db/001-draft-schema.sql',import.meta.url),'utf8');
 await transaction(pool,async c=>{
  await c.query('SELECT pg_advisory_xact_lock(784211001)');
  await c.query(ddl);
  for(const file of ['product-identity','product-workspace'])
   await c.query(await readFile(new URL('../db/'+file+'.sql',import.meta.url),'utf8'));
  await c.query(await readFile(new URL('../db/payment-backoffice.sql',import.meta.url),'utf8'));
  for(const v of catalog)await c.query('INSERT INTO wearable_draft.variants(sku,finish,size,reference_price_cents) VALUES($1,$2,$3,$4) ON CONFLICT(sku) DO NOTHING',[v.sku,v.finish,v.size,v.unit_price_cents]);
  for(const p of products)await c.query('INSERT INTO wearable_draft.editorial(page_id) VALUES($1) ON CONFLICT(page_id) DO NOTHING',[p.id]);
 });
}
export function postgresDraftStores(pool){
 const list=async()=> (await pool.query('SELECT * FROM wearable_draft.variants ORDER BY finish,size')).rows;
 const get=async sku=>(await pool.query('SELECT * FROM wearable_draft.variants WHERE sku=$1',[sku])).rows[0];
 async function update(sku,patch){
  const keys=selectKeys(patch,variantKeys);
  for(const k of keys){const v=patch[k];if(v===null)continue;if(k==='gtin'){if(!validGtin(v))throw Error('Invalid GTIN checksum or length');}else if(k==='source_note'){if(typeof v!=='string'||v.length>500||!v.trim())throw Error('Source note must be 1–500 characters');}else if(!Number.isSafeInteger(v)||v<0||v>1000000000||(k==='retail_price_cents'&&v===0))throw Error('Invalid nonnegative integer quantity or cents');}
  try{return await transaction(pool,async c=>{
   if(patch.gtin){
    await c.query('SELECT pg_advisory_xact_lock(784211003)');
    const duplicate=await c.query(`SELECT 1 FROM wearable_draft.variant_proposal_key k
      JOIN wearable_draft.variant_identity i USING(variant_id) WHERE i.sku<>$1 AND k.gtin=$2
      UNION ALL SELECT 1 FROM wearable_draft.variants WHERE sku<>$1 AND lpad(gtin,14,'0')=$2`,[sku,patch.gtin.padStart(14,'0')]);
    if(duplicate.rowCount)throw Error('GTIN already assigned to another variant');
   }
   const old=(await c.query('SELECT * FROM wearable_draft.variants WHERE sku=$1 FOR UPDATE',[sku])).rows[0];if(!old)throw Error('Unknown SKU');if(old.revision!==patch.revision)throw Error('Revision conflict; reload the record');
   const next={...old,...patch};if(variantKeys.some(k=>k!=='source_note'&&next[k]!==null)&&!next.source_note?.trim())throw Error('Record the source of supplied data');
   const now=new Date().toISOString(),values=keys.map(k=>patch[k]);
   const result=await c.query(`UPDATE wearable_draft.variants SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')}, revision=revision+1, updated_at=$${keys.length+1} WHERE sku=$${keys.length+2} RETURNING *`,[...values,now,sku]);
   await c.query('INSERT INTO wearable_draft.audit(sku,old_revision,new_revision,changed_fields,created_at) VALUES($1,$2,$3,$4,$5)',[sku,old.revision,old.revision+1,JSON.stringify(keys),now]);return result.rows[0];
  });}catch(e){if(e.code==='23505')throw Error('GTIN already assigned to another variant');throw e;}
 }
 const overview=async()=>{const rows=await list();return {mode:'private-draft',count:rows.length,gtin_entered:rows.filter(v=>v.gtin!==null).length,stock_entered:rows.filter(v=>v.stock_quantity!==null).length,price_entered:rows.filter(v=>v.retail_price_cents!==null).length,cost_entered:rows.filter(v=>v.supplier_cost_cents!==null).length,publication_enabled:false,checkout_enabled:false,rows};};
 const editorialList=async()=> (await pool.query('SELECT * FROM wearable_draft.editorial ORDER BY page_id')).rows.map(r=>({...r,path:productPath(r.page_id),indexing_enabled:false}));
 async function editorialUpdate(id,patch){
  if(!products.some(p=>p.id===id))throw Error('Unknown page');const keys=selectKeys(patch,Object.keys(editorialLimits));
  for(const k of keys)if(typeof patch[k]!=='string'||patch[k].length>editorialLimits[k])throw Error('Invalid '+k+' length');
  return transaction(pool,async client=>{
   const before=(await client.query('SELECT * FROM wearable_draft.editorial WHERE page_id=$1 FOR UPDATE',[id])).rows[0];
   if(!before||before.revision!==patch.revision)throw Error('Revision conflict; reload the record');
   const now=new Date().toISOString();
   const changed=keys.filter(k=>before[k]!==patch[k].trim());
   const r=await client.query(`UPDATE wearable_draft.editorial SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')}, revision=revision+1, updated_at=$${keys.length+1} WHERE page_id=$${keys.length+2} AND revision=$${keys.length+3} RETURNING *`,[...keys.map(k=>patch[k].trim()),now,id,patch.revision]);
   await client.query('INSERT INTO wearable_draft.editorial_audit(page_id,revision,changed_fields,created_at) VALUES($1,$2,$3,$4)',
    [id,r.rows[0].revision,JSON.stringify(changed),now]);
   return r.rows[0];
  });
 }
 const audit=async()=> (await pool.query(`
  SELECT 'editorial' AS kind,page_id,revision AS new_revision,changed_fields,created_at FROM wearable_draft.editorial_audit
  UNION ALL SELECT 'media',page_id,revision,'["artwork"]',created_at FROM wearable_draft.product_media
  ORDER BY created_at DESC,new_revision DESC LIMIT 100`)).rows;
 return {db:{get,list,update,overview,audit:async()=> (await pool.query('SELECT * FROM wearable_draft.audit ORDER BY id DESC LIMIT 100')).rows},editorial:{media:postgresMedia(pool),audit,list:editorialList,update:editorialUpdate}};
}
const requiredDraftTables=["variants","audit","editorial","product_media","editorial_audit","payment_credentials","payment_history","customers","customer_events","gateway_runtime","gateway_revisions","manual_method_versions","manual_choices","payment_operations_log","product_identity","variant_identity","editorial_identity","product_proposal","product_history","product_creation","variant_proposal_key","stock_observation","product_route","product_route_event","product_batch","product_release","product_checks","editorial_exception","product_inspection","product_presets","product_adjustment","product_edit_request","product_search_observation","category_event","product_route_failure","payment_staff_events","payment_disputes","provider_payouts","provider_entries","payment_checks","payment_acknowledgements","manual_receipts"];
export async function verifyProductionDraftSchema(pool){
 const role=(await pool.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0];
 if(!role||role.rolsuper||role.rolbypassrls)throw Error('Production database role must not be superuser or BYPASSRLS');
 const result=await pool.query(`SELECT c.relname,c.relrowsecurity,c.relforcerowsecurity,EXISTS(SELECT 1 FROM pg_policies p WHERE p.schemaname='wearable_draft' AND p.tablename=c.relname AND p.policyname='wearable_service_only' AND p.cmd='ALL') AS service_policy FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='wearable_draft' AND c.relkind='r'`);
 const byName=new Map(result.rows.map(row=>[row.relname,row]));
 if(requiredDraftTables.some(name=>!byName.has(name)))throw Error('Production wearable_draft schema is incomplete; run the explicit draft-schema migration');
 if(result.rows.some(t=>!t.relrowsecurity||!t.relforcerowsecurity||!t.service_policy))throw Error('Production wearable_draft RLS migration is missing or incomplete');
}
export async function prepareDraftSchema(pool,{production=false}={}){
 if(production)return verifyProductionDraftSchema(pool);
 return initializeDraftSchema(pool);
}
export async function openPostgresDrafts(connectionString){
 if(typeof connectionString!=='string'||!/^postgres(?:ql)?:\/\//.test(connectionString))throw Error('A PostgreSQL connection URL is required');
 const {Pool}=await import('pg');const pool=new Pool({connectionString,max:5,connectionTimeoutMillis:5000,statement_timeout:10000,idleTimeoutMillis:30000,options:'-c app.actor_role=service'});
 pool.on('error',()=>console.error('PostgreSQL idle connection error'));
 try{await prepareDraftSchema(pool,{production:process.env.NODE_ENV==='production'});return {...postgresDraftStores(pool),products:productWorkspace(pool,transaction),published:path=>publishedProduct(pool,path),guard:staffGuard(pool),operations:paymentOperations(pool,transaction),manual:{overview:()=>manualOverview(pool),save:input=>transaction(pool,c=>saveManual(c,input))},customers:customerStore(pool,transaction),payments:paymentAdmin(pool,transaction),sandboxReport:()=>sandboxReport(pool),providerReport:()=>providerReport(pool),refunds:refundAdmin(pool,transaction),transactions:transactionAdmin(pool,transaction),ping:()=>pool.query('SELECT 1'),close:()=>pool.end()};}catch(e){await pool.end();throw e;}
}
