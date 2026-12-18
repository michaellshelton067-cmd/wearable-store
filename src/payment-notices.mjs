import {ensure,audit} from './payment-staff.mjs';

const feed=`WITH notices AS (
 SELECT 'payment-'||e.id AS notice,e.created_at AS occurred,p.id AS payment,p.order_number,
  CASE e.kind WHEN 'medusa.capture_recorded' THEN 'Payment recorded'
   WHEN 'medusa.refund_recorded' THEN 'Refund recorded'
   WHEN 'refund.uncertain' THEN 'Check provider before retrying refund'
   WHEN 'recovery.declined' THEN 'Payment declined'
   WHEN 'webhook.dead' THEN 'Review isolated delivery'
   WHEN 'medusa.recheck_review' THEN 'Compare provider and native records'
   WHEN 'medusa.void_recorded' THEN 'Cancellation recorded' END AS message
 FROM sandbox_payment_events e JOIN sandbox_payments p ON p.id=e.payment_id
 WHERE e.kind IN ('medusa.capture_recorded','medusa.refund_recorded','refund.uncertain','recovery.declined',
  'webhook.dead','medusa.recheck_review','medusa.void_recorded')
 UNION ALL
 SELECT 'case-'||d.id||'-'||coalesce(extract(epoch FROM deadline)::bigint::text,'unknown'),
  d.checked_at,d.payment_id,p.order_number,CASE WHEN deadline IS NULL THEN 'Check dispute deadline'
   WHEN deadline<=now() THEN 'Dispute deadline passed' ELSE 'Dispute evidence due within 72 hours' END
 FROM wearable_draft.payment_disputes d JOIN sandbox_payments p ON p.id=d.payment_id
 WHERE d.state='response' AND d.submission IS DISTINCT FROM 'confirmed' AND (deadline IS NULL OR deadline<=now()+interval '3 days')
 UNION ALL
 SELECT 'hold-'||id,authorized_at,id,order_number,'Review expiring authorization'
 FROM sandbox_payments WHERE state='authorized' AND authorization_expires_at<=now()+interval '24 hours'
)`;

export async function notices(pool,transaction,actor,notice){
 if(notice!==undefined){
  ensure(typeof notice==='string'&&/^[a-z0-9-]{1,90}$/.test(notice));
  await transaction(pool,async c=>{
   const saved=await c.query(feed+` INSERT INTO wearable_draft.payment_acknowledgements(actor,notice)
    SELECT $1,notice FROM notices WHERE notice=$2 ON CONFLICT DO NOTHING`,[actor,notice]);
   if(saved.rowCount)await audit(c,actor,'acknowledge',notice,'acknowledged');
  });
 }
 return (await pool.query(feed+` SELECT n.* FROM notices n WHERE NOT EXISTS
  (SELECT FROM wearable_draft.payment_acknowledgements a WHERE a.actor=$1 AND a.notice=n.notice)
  ORDER BY occurred DESC NULLS LAST,notice LIMIT 100`,[actor])).rows;
}
