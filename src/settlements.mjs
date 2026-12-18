import {randomUUID,createHash} from 'node:crypto';
import {ensure,audit} from './payment-staff.mjs';

const ref=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(s);
const money=n=>Number.isSafeInteger(n)&&Math.abs(n)<=1e10;
export function stripePayout(st){
 return async reference=>{
  ensure(ref(reference)&&reference.startsWith('po_'));
  const payout=await st('/payouts/'+reference);
  ensure(payout.id===reference&&payout.livemode===false&&payout.status==='paid'&&payout.automatic===true);
  const entries=[];
  let cursor='';
  for(let page=0;page<10;page++){
   const data=await st('/balance_transactions?payout='+reference+'&limit=100'+cursor);
   ensure(Array.isArray(data.data)&&data.data.length&&typeof data.has_more==='boolean');
   for(const row of data.data){
    ensure(row.currency===payout.currency&&ref(row.id));
    if(row.type==='payout'&&row.source===reference)continue;
    entries.push({entry:row.id,source:row.source??row.id,gross:row.amount,fee:row.fee,net:row.net});
   }
   if(!data.has_more)return {provider:'stripe',reference,amount:payout.amount,currency:payout.currency,
    paidOn:new Date(payout.arrival_date*1000).toISOString().slice(0,10),entries};
   cursor='&starting_after='+data.data.at(-1).id;
  }
  throw Error('Payout exceeds import bound');
 };
}

export async function savePayout(pool,transaction,actor,data,origin){
 const {provider,reference,currency,paidOn,amount}=data;
 ensure(['stripe','paypal'].includes(provider)&&ref(reference)&&typeof currency==='string'&&/^[a-z]{3}$/.test(currency));
 ensure(typeof paidOn==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(paidOn)&&money(amount));
 ensure(Array.isArray(data.entries)&&data.entries.length&&data.entries.length<=1000);
 const entries=data.entries.map(({entry,source,gross,fee,net})=>{
  ensure(ref(entry)&&ref(source)&&[gross,fee,net].every(money)&&gross-fee===net);
  return {entry,source,gross,fee,net};
 }).sort((a,b)=>a.entry.localeCompare(b.entry));
 ensure(new Set(entries.map(v=>v.entry)).size===entries.length);
 const fingerprint=createHash('sha256').update(JSON.stringify({provider,reference,currency,paidOn,amount,entries})).digest('hex');
 return transaction(pool,async c=>{
  const id=randomUUID();
  const saved=await c.query(`INSERT INTO wearable_draft.provider_payouts
   (id,provider,reference,currency,paid_on,amount,origin,fingerprint,actor)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(provider,reference) DO NOTHING`,
   [id,provider,reference,currency,paidOn,amount,origin,fingerprint,actor]);
  if(!saved.rowCount){
   const existing=(await c.query('SELECT id,fingerprint FROM wearable_draft.provider_payouts WHERE provider=$1 AND reference=$2',[provider,reference])).rows[0];
   ensure(existing.fingerprint===fingerprint);
   return existing.id;
  }
  await c.query(`INSERT INTO wearable_draft.provider_entries
    SELECT $1,entry,source,gross,fee,net FROM jsonb_to_recordset($2::jsonb)
    AS t(entry text,source text,gross bigint,fee bigint,net bigint)`,[id,JSON.stringify(entries)]);
  await audit(c,actor,'payout',id,origin);
  return id;
 });
}

// The queue is rebuilt from immutable statement rows and the current ledger.
// A late payment or completed refund can clear a missing-reference exception.
const ledger=`WITH lines AS (
 SELECT p.id,p.provider,p.reference,p.currency,p.paid_on,p.amount,p.origin,e.entry,e.source,e.gross,e.fee,e.net,
  count(*) OVER(PARTITION BY p.provider,e.entry) AS repeated,
  count(*) OVER(PARTITION BY p.provider,e.source) AS reused,
  sum(e.net) OVER(PARTITION BY p.id) AS total
 FROM wearable_draft.provider_payouts p JOIN wearable_draft.provider_entries e ON e.payout_id=p.id
), expected AS (
 SELECT provider,capture_id AS source,amount AS signed,id AS payment_id,order_number,currency
 FROM sandbox_payments WHERE capture_id IS NOT NULL AND state IN ('paid','refunding','refunded')
 UNION ALL SELECT provider,refund_id,-amount,id,order_number,currency FROM sandbox_payments
 WHERE state='refunded' AND refund_id IS NOT NULL
 UNION ALL SELECT p.provider,r.provider_ref,-r.amount,p.id,p.order_number,p.currency FROM sandbox_refund_requests r
 JOIN sandbox_payments p ON p.id=r.payment_id WHERE r.status='completed' AND r.provider_ref IS NOT NULL
), checked AS (
 SELECT l.*,x.payment_id,x.order_number,
 CASE WHEN repeated>1 OR reused>1 THEN 'duplicate'
 WHEN x.payment_id IS NULL THEN 'unmatched'
 WHEN x.currency<>l.currency THEN 'currency mismatch'
 WHEN x.signed<>l.gross THEN 'gross mismatch'
 WHEN l.amount<>l.total THEN 'payout mismatch'
 WHEN x.order_number IS NULL THEN 'order missing'
 ELSE 'matched' END AS result
 FROM lines l LEFT JOIN expected x ON x.provider=l.provider AND x.source=l.source
)`;

export async function payouts(pool){
 return (await pool.query(ledger+` SELECT id,provider,reference,paid_on::text,currency,origin,amount,
  sum(gross) AS gross,sum(fee) AS fees,sum(net) AS net,amount-sum(net) AS difference,
  count(*) FILTER(WHERE result<>'matched') AS exceptions
  FROM checked GROUP BY id,provider,reference,paid_on,currency,origin,amount ORDER BY paid_on DESC,id`)).rows;
}
export async function exceptions(pool){
 return (await pool.query(ledger+` SELECT provider,reference,entry,payment_id,order_number,currency,gross,net,result FROM checked WHERE result<>'matched'
  UNION ALL SELECT provider,NULL,NULL,payment_id,order_number,currency,signed,NULL,'awaiting statement'
  FROM expected x WHERE NOT EXISTS(SELECT FROM lines l WHERE l.provider=x.provider AND l.source=x.source)
  ORDER BY provider,reference,entry`)).rows;
}
export async function exportLedger(pool,id){
 const rows=(await pool.query(ledger+` SELECT provider,reference,paid_on::text,origin,entry,source,payment_id,order_number,currency,gross,fee,net,result
  FROM checked WHERE id=$1 ORDER BY entry`,[id])).rows;
 ensure(rows.length>0);
 const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 return [Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).map(cell).join(','))].join('\r\n')+'\r\n';
}
