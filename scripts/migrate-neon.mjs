import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const tables=[
 ['variants',['sku','finish','size','reference_price_cents','gtin','stock_quantity','retail_price_cents','supplier_cost_cents','source_note','revision','updated_at'],'sku'],
 ['editorial',['page_id','title','description','keyword','review_note','revision','updated_at'],'page_id'],
 ['product_media',['page_id','revision','view','alt','caption','created_at'],'page_id'],
 ['editorial_audit',['page_id','revision','changed_fields','created_at'],'page_id'],
 ['audit',['id','sku','old_revision','new_revision','changed_fields','created_at'],'id']
];
export function validateTarget(value){
 const u=new URL(value);
 if(!['postgres:','postgresql:'].includes(u.protocol)||!u.hostname.endsWith('.neon.tech')||u.hostname.includes('-pooler.')||u.hostname.split('.')[0].endsWith('-pooler')||u.pathname!=='/wearable_catalog'||u.searchParams.get('sslmode')!=='verify-full')throw Error('Use a direct Neon wearable_catalog URL with sslmode=verify-full');
 if([...u.searchParams.keys()].some(k=>!['sslmode','channel_binding'].includes(k)))throw Error('Unexpected target connection option');
 return u.toString();
}
async function snapshot(client){
 const data={};
 for(const [table,cols,order] of tables){
  const history=table==='product_media'||table==='editorial_audit';
  if(history&&!(await client.query('SELECT to_regclass($1) AS name',['wearable_draft.'+table])).rows[0].name){
   data[table]=[];
   continue;
  }
  const sort=order+(order==='id'?'':' COLLATE "C"')+(history?',revision':'');
  data[table]=(await client.query('SELECT '+cols.join(',')+' FROM wearable_draft.'+table+' ORDER BY '+sort)).rows;
 }
 return data;
}
function digest(data){return createHash('sha256').update(JSON.stringify(data)).digest('hex');}
export async function migrateCatalog(source,target,{apply=false}={}){
 let sourceTx=false,targetTx=false;
 try{
  await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');sourceTx=true;
  const data=await snapshot(source);
  if(data.variants.length!==48||data.editorial.length!==6)throw Error('Unexpected source catalog size');
  const counts=Object.fromEntries(Object.entries(data).map(([k,v])=>[k,v.length]));
  await target.query('BEGIN');targetTx=true;
  await target.query('SELECT pg_advisory_xact_lock(784211001)');
  const present=await target.query("SELECT 1 FROM pg_namespace WHERE nspname='wearable_draft'");
  if(present.rowCount)throw Error('Target schema already exists; refusing overwrite');
  if(!apply){await target.query('ROLLBACK');targetTx=false;await source.query('COMMIT');sourceTx=false;return {mode:'dry-run',counts,digest:digest(data)};}
  const schema=await readFile(new URL('../db/001-draft-schema.sql',import.meta.url),'utf8');
  await target.query(schema);
  for(const [table,cols] of tables){
   const placeholders=cols.map((_,i)=>'$'+(i+1)).join(',');
   const sql='INSERT INTO wearable_draft.'+table+' ('+cols.join(',')+') '+(table==='audit'?'OVERRIDING SYSTEM VALUE ':'')+'VALUES ('+placeholders+')';
   for(const row of data[table])await target.query(sql,cols.map(k=>row[k]));
  }
  await target.query("SELECT setval(pg_get_serial_sequence('wearable_draft.audit','id'), COALESCE(MAX(id),1), COUNT(*)>0) FROM wearable_draft.audit");
  const copied=await snapshot(target);
  if(digest(data)!==digest(copied))throw Error('Copied records failed verification');
  await target.query('COMMIT');targetTx=false;
  await source.query('COMMIT');sourceTx=false;
  return {mode:'copied',counts,digest:digest(data)};
 }catch(e){
  if(targetTx)await target.query('ROLLBACK').catch(()=>{});
  if(sourceTx)await source.query('ROLLBACK').catch(()=>{});
  throw e;
 }
}
async function main(){
 const apply=process.argv.includes('--apply');
 if(process.argv.slice(2).some(x=>x!=='--apply'))throw Error('Unsupported flag');
 if(apply&&process.env.CATALOG_WRITES_PAUSED!=='true')throw Error('Pause catalog edits before copying');
 const {Client}=await import('pg');
 const source=new Client({connectionString:process.env.SOURCE_DATABASE_URL,connectionTimeoutMillis:10000,statement_timeout:30000});
 const target=new Client({connectionString:validateTarget(process.env.NEON_DATABASE_URL),connectionTimeoutMillis:15000,statement_timeout:30000});
 if(!process.env.SOURCE_DATABASE_URL)throw Error('Source connection required');
 try{await source.connect();await target.connect();console.log(JSON.stringify(await migrateCatalog(source,target,{apply})));}finally{await Promise.allSettled([source.end(),target.end()]);}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Migration stopped. Check connection settings, target emptiness, and source record counts. No connection secrets printed.');process.exitCode=1;});
