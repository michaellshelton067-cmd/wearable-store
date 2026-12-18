import {catalog} from './commerce.mjs';
const productCount=new Set(catalog.map(v=>v.id)).size;
const config={
 payload:{name:'Payload CMS',db:'wearable_payload',role:'payload_monitor',key:'PAYLOAD_MONITOR_DATABASE_URL',fields:['migrations','editorial_records']},
 medusa:{name:'Medusa',db:'wearable_medusa',role:'medusa_monitor',key:'MEDUSA_MONITOR_DATABASE_URL',fields:['migrations','matched_variants','matched_rows','matched_products','missing_variants','unexpected_variants','non_draft_products','total_products']}
};
async function query(connectionString){
 const {Client}=await import('pg');
 const client=new Client({connectionString,connectionTimeoutMillis:3500,statement_timeout:3000});
 try{await client.connect();return (await client.query('SELECT * FROM wearable_monitor.summary')).rows;}
 finally{await client.end().catch(()=>{});}
}
export async function providerDatabaseStatus(name,{env=process.env,read=query}={}){
 const c=config[name];if(!c)throw Error('Unknown provider');
 if(!env[c.key])return null;
 try{
  const u=new URL(env[c.key]);
  if(!['postgresql:','postgres:'].includes(u.protocol)||!u.hostname.endsWith('.neon.tech')||u.username!==c.role||u.pathname!=='/'+c.db||u.searchParams.get('sslmode')!=='verify-full'||[...u.searchParams.keys()].some(k=>k!=='sslmode'&&k!=='channel_binding'))throw Error('Invalid monitor connection');
  const rows=await read(u.toString());if(!Array.isArray(rows)||rows.length!==1)throw Error('Invalid summary');
  const counts={};for(const k of c.fields){if(!Number.isSafeInteger(rows[0][k])||rows[0][k]<0)throw Error('Invalid count');counts[k]=rows[0][k];}
  const reconciliation=name==='medusa'?{expected_variants:catalog.length,reconciled:counts.migrations===189&&counts.matched_variants===catalog.length&&counts.matched_rows===catalog.length&&counts.matched_products===productCount&&counts.total_products===productCount&&counts.missing_variants===0&&counts.unexpected_variants===0&&counts.non_draft_products===0}:{};
  return {name:c.name,status:'database_only',...counts,...reconciliation,runtime_verified:false};
 }catch{return {name:c.name,status:'unavailable',runtime_verified:false};}
}
