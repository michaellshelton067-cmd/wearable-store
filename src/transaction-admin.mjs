import {createHash} from 'node:crypto';
import {checkoutGateway} from './gateway-config.mjs';
import {reconcile,processDelivery} from './provider-payments.mjs';

export function filters({query='',provider='',state='',page=1}){
 if(!['','stripe','paypal'].includes(provider)||!['','quoted','pending','authorized','canceled','paid','refunding','refunded'].includes(state)||
  !Number.isInteger(page)||page<1||page>100000||typeof query!=='string'||!/^[a-zA-Z0-9_-]{0,128}$/.test(query))
  throw Error('Invalid transaction filters');
 return [query.toLowerCase(),provider,state,(page-1)*25];
}
export function csv(rows){
 const cell=value=>{
  const text=String(value);
  return '"'+(/^[\s]*[=+@-]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
 };
 return ['payment_id,gateway,state,amount_minor,currency,updated_at',
  ...rows.map(row=>[row.id,row.provider,row.state,row.amount,'USD',row.updated_at].map(cell).join(','))].join('\r\n')+'\r\n';
}
export function transactionAdmin(pool,env=process.env,fetchImpl=fetch){
 const enabled=env.PAYMENT_SETTINGS_SOURCE==='admin';
 const canExport=env.PAYMENT_EXPORT_ENABLED==='true';
 const log=(id,action,outcome,count=null)=>pool.query(`INSERT INTO wearable_draft.payment_operations_log
  (payment_id,action,outcome,actor,record_count) VALUES($1,$2,$3,'editor',$4)`,[id,action,outcome,count]);
 async function list(input,editor){
  const params=filters(input);
  const exists=(await pool.query("SELECT to_regclass('public.sandbox_payments') AS ledger")).rows[0].ledger;
  if(!exists)return null;
  const result=await pool.query(`WITH matches AS (
   SELECT id,coalesce(provider,'unselected') AS provider,state,amount,updated_at FROM public.sandbox_payments
   WHERE (provider IS NOT NULL OR (medusa_order_id IS NOT NULL AND EXISTS (
    SELECT FROM public.sandbox_payment_events e WHERE e.payment_id=sandbox_payments.id AND e.kind LIKE 'access.%'
   ))) AND ($1='' OR strpos(id::text,$1)>0 OR ($5 AND
    (lower(remote_id)=$1 OR lower(capture_id)=$1 OR lower(refund_id)=$1)))
   AND ($2='' OR provider=$2) AND ($3='' OR state=$3)
  ) SELECT count(*)::int AS count,coalesce((SELECT json_agg(page) FROM
   (SELECT * FROM matches ORDER BY updated_at DESC,id LIMIT 25 OFFSET $4) page),'[]') AS rows FROM matches`,[...params,editor]);
  const snapshot=createHash('sha256').update(JSON.stringify(result.rows[0].rows)).digest('hex');
  return {...result.rows[0],snapshot,page:input.page||1,canExport:editor&&canExport};
 }
 async function detail(id,editor){
  const result=await pool.query(`SELECT p.id,p.provider,p.state,p.amount,p.updated_at,p.expires_at,p.order_number,p.synced_at,p.authorized_at,p.voided_at,p.native_refunded,p.refunded_minor,p.command,p.command_at,p.recheck_at,
   p.recovery_status,p.authorization_expires_at,p.access_until,
   CASE WHEN $2 THEN p.remote_id END AS reference,
   CASE WHEN $2 THEN p.capture_id END AS capture,
   CASE WHEN $2 THEN p.refund_id END AS refund,
   coalesce((SELECT json_agg(d ORDER BY d.id DESC) FROM
    (SELECT id::text,status,attempts,retry_at,updated_at FROM public.sandbox_provider_deliveries
     WHERE payment_id=p.id ORDER BY id DESC) d),'[]') AS deliveries,
   coalesce((SELECT json_agg(e ORDER BY e.seq DESC) FROM
    (SELECT id AS seq,kind,created_at FROM public.sandbox_payment_events WHERE payment_id=p.id) e),'[]') AS history,
   coalesce((SELECT json_agg(event) FROM
    (SELECT action,outcome,actor,created_at FROM wearable_draft.payment_operations_log WHERE payment_id=p.id ORDER BY id DESC LIMIT 50) event),'[]') AS operations
   FROM public.sandbox_payments p WHERE p.id=$1 AND (p.provider IS NOT NULL OR
    (p.medusa_order_id IS NOT NULL AND EXISTS (SELECT FROM public.sandbox_payment_events e
     WHERE e.payment_id=p.id AND e.kind LIKE 'access.%')))`,[id,editor]);
  const row=result.rows[0];
  return row?{...row,canVerify:!!(enabled&&editor&&row.reference)}:null;
 }
 async function verify(id){
  if(!enabled)throw Error('Managed credentials required');
  const record=await detail(id,true);
  if(!record?.canVerify)throw Error('Payment unavailable');
  await log(id,'status','requested');
  try{
   const {gateway}=await checkoutGateway(pool,env,fetchImpl);
   await reconcile(pool,gateway,id);
   await log(id,'status','completed');
   return detail(id,true);
  }catch{
   await log(id,'status','failed');
   throw Error('Provider verification failed');
  }
 }
 async function exportPage(input){
  if(!canExport)throw Error('Export disabled');
  const page=await list(input,true);
  if(!page?.rows.length||input.snapshot!==page.snapshot)throw Error('Page changed');
  const data=csv(page.rows);
  await log(null,'export','completed',page.rows.length);
  return data;
 }
 async function replay(id,sequence){
  if(!enabled||typeof sequence!=='string'||!/^\d{1,18}$/.test(sequence))throw Error('Invalid replay');
  const {gateway}=await checkoutGateway(pool,env,fetchImpl);
  await processDelivery(pool,gateway,id,sequence,true);
  return detail(id,true);
 }
 return {list,detail,verify,exportPage,replay};
}
