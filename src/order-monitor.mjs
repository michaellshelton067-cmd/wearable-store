const keys=['orders','pending','canceled','fulfillments','shipped','delivered','inventory_items','inventory_levels'];
const states=new Set(['pending','completed','canceled','archived','requires_action']);
const count=n=>Number.isSafeInteger(n)&&n>=0;
async function readOrders(connectionString){
 const {Client}=await import('pg');
 const client=new Client({connectionString,connectionTimeoutMillis:3500,statement_timeout:3000});
 try{await client.connect();await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');const summary=(await client.query('SELECT * FROM wearable_monitor.orders_summary')).rows;const recent=(await client.query('SELECT * FROM wearable_monitor.recent_orders ORDER BY created_at DESC,order_number DESC LIMIT 50')).rows;await client.query('COMMIT');return {summary,recent};}
 finally{await client.end().catch(()=>{});}
}
export async function orderMonitor({env=process.env,read=readOrders}={}){
 const unavailable=status=>({status,source:'medusa_database',actions_enabled:false,checkout_available:false,summary:null,orders:[]});
 if(!env.MEDUSA_MONITOR_DATABASE_URL)return unavailable('not_connected');
 try{
  const u=new URL(env.MEDUSA_MONITOR_DATABASE_URL);
  if(!['postgresql:','postgres:'].includes(u.protocol)||!u.hostname.endsWith('.neon.tech')||u.username!=='medusa_monitor'||u.pathname!=='/wearable_medusa'||u.searchParams.get('sslmode')!=='verify-full'||[...u.searchParams.keys()].some(k=>!['sslmode','channel_binding'].includes(k)))throw Error('Invalid connection');
  const {summary,recent}=await read(u.toString());
  if(!Array.isArray(summary)||summary.length!==1||!Array.isArray(recent)||recent.length>50)throw Error('Invalid order snapshot');
  const totals={};for(const k of keys){if(!count(summary[0][k]))throw Error('Invalid aggregate');totals[k]=summary[0][k];}
  if(totals.pending+totals.canceled>totals.orders||totals.delivered>totals.shipped||totals.shipped>totals.fulfillments||recent.length>totals.orders)throw Error('Invalid aggregate relationships');
  const orders=recent.map(r=>{if(!count(r.order_number)||!states.has(r.status)||!['fulfillments','shipped','delivered'].every(k=>count(r[k]))||r.delivered>r.shipped||r.shipped>r.fulfillments)throw Error('Invalid row');const date=new Date(r.created_at);if(!Number.isFinite(date.getTime()))throw Error('Invalid date');return {order_number:r.order_number,status:r.status,created_at:date.toISOString(),fulfillments:r.fulfillments,shipped:r.shipped,delivered:r.delivered};});
  return {status:'database_only',source:'medusa_database',actions_enabled:false,checkout_available:false,summary:totals,orders};
 }catch{return unavailable('unavailable');}
}
