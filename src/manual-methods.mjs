import {paymentsEnabled} from './provider-payments.mjs';

const labels={bank:'Bank transfer',cod:'Cash on delivery',check:'Check'};
const initial=Object.entries(labels).map(([id,title])=>({id,title,enabled:false,description:'',instructions:'',icon:id}));
export function manualEnabled(env){
 return paymentsEnabled(env)&&env.PAYMENT_SETTINGS_SOURCE==='admin';
}
function clean(text,max){
 if(typeof text!=='string'||text.length>max||/[<>\x00-\x09\x0b\x0c\x0e-\x1f]/.test(text)||
  /(?:sk|pk|rk)_(?:live|test)_|whsec_|(?:\d[ -]?){13,19}/.test(text))throw Error('Invalid method text');
 return text.trim();
}
export function validateMethods(methods){
 if(!Array.isArray(methods)||methods.length!==initial.length||initial.some(m=>!methods.some(row=>row.id===m.id)))
  throw Error('Invalid method list');
 return methods.map(({id,title,enabled,description,instructions,icon})=>{
  title=clean(title,60);instructions=clean(instructions,500);
  if(!title||typeof enabled!=='boolean'||enabled&&!instructions||!['bank','cod','check','none'].includes(icon))throw Error('Invalid method settings');
  return {id,title,enabled,description:clean(description,200),instructions,icon};
 });
}
export async function manualSettings(pool){
 return (await pool.query('SELECT revision,methods FROM wearable_draft.manual_method_versions ORDER BY revision DESC LIMIT 1')).rows[0]||
  {revision:0,methods:structuredClone(initial)};
}
export async function saveManual(c,{revision,methods,restore}){
 await c.query('SELECT pg_advisory_xact_lock(784211003)');
 if((await manualSettings(c)).revision!==revision)throw Error('Revision conflict');
 if(restore!==undefined){
  if(!Number.isSafeInteger(restore)||restore<1||restore>=revision)throw Error('Invalid revision');
  methods=(await c.query('SELECT methods FROM wearable_draft.manual_method_versions WHERE revision=$1',[restore])).rows[0]?.methods;
 }
 const entries=validateMethods(methods);
 await c.query("INSERT INTO wearable_draft.manual_method_versions(revision,methods,actor) VALUES($1,$2,'editor')",[revision+1,JSON.stringify(entries)]);
 return {revision:revision+1,methods:entries};
}
export async function manualOverview(pool){
 const history=(await pool.query('SELECT revision,actor,created_at,methods FROM wearable_draft.manual_method_versions ORDER BY revision DESC LIMIT 20')).rows;
 const choices=(await pool.query('SELECT order_number,method,revision,created_at FROM wearable_draft.manual_choices ORDER BY created_at DESC LIMIT 50')).rows;
 return {...await manualSettings(pool),history,choices};
}
function eligible(order){
 return order?.status==='pending'&&order.payment==='not_paid'&&order.fulfillment==='not_fulfilled'&&
  typeof order.id==='string'&&/^order_[a-zA-Z0-9_-]+$/.test(order.id)&&Number.isSafeInteger(order.number);
}
export async function manualOffers(pool,customerId,orders){
 const {revision,methods}=await manualSettings(pool);
 const owned=orders.filter(eligible);
 const choices=(await pool.query(`SELECT c.order_id,c.method,v.methods FROM wearable_draft.manual_choices c
  JOIN wearable_draft.manual_method_versions v USING(revision)
  WHERE c.customer_id=$1 AND c.order_id=ANY($2::text[])`,[customerId,owned.map(order=>order.id)])).rows;
 return owned.map(order=>{
  const chosen=choices.find(c=>c.order_id===order.id);
  const selection=chosen?.methods.find(m=>m.id===chosen.method);
  return {number:order.number,revision,selection,options:selection?[]:methods.filter(m=>m.enabled)};
 });
}
export async function chooseManual(pool,customerId,order,method,revision){
 if(!customerId||!eligible(order)||!Object.hasOwn(labels,method))throw Error('Order unavailable');
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  await c.query('SELECT pg_advisory_xact_lock_shared(784211003)');
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[order.id]);
  if((await c.query("SELECT to_regclass('public.sandbox_payments') AS ledger")).rows[0].ledger){
   const existing=(await c.query('SELECT id,provider FROM sandbox_payments WHERE medusa_order_id=$1 FOR UPDATE',[order.id])).rows[0];
   if(existing?.provider)throw Error('Online payment in progress');
   if(existing){
    await c.query("INSERT INTO sandbox_payment_events(payment_id,kind) SELECT id,'access.revoked' FROM sandbox_payments WHERE id=$1 AND access_hash IS NOT NULL",[existing.id]);
    await c.query('UPDATE sandbox_payments SET expires_at=now(),access_hash=null,access_until=null WHERE id=$1',[existing.id]);
   }
  }
  const current=await manualSettings(c);
  const choice=current.methods.find(m=>m.id===method&&m.enabled);
  if(!choice||revision!==current.revision)throw Error('Method unavailable');
  await c.query(`INSERT INTO wearable_draft.manual_choices(order_id,customer_id,order_number,method,revision)
   VALUES($1,$2,$3,$4,$5) ON CONFLICT(order_id) DO NOTHING`,[order.id,customerId,order.number,method,revision]);
  const stored=(await c.query('SELECT method,revision FROM wearable_draft.manual_choices WHERE order_id=$1 AND customer_id=$2',[order.id,customerId])).rows[0];
  if(stored?.method!==method||stored.revision!==revision)throw Error('Existing selection');
  await c.query('COMMIT');
  return {selection:choice};
 }catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}
