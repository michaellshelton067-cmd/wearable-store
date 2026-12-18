import {verifySandbox} from './payment-admin.mjs';
import {ensure} from './payment-staff.mjs';
import {exceptions} from './settlements.mjs';

export async function probe(pool,provider,connect,env,request){
 ensure(['stripe','paypal'].includes(provider));
 const {rows:[credential]}=await pool.query('SELECT revision,account_id FROM wearable_draft.payment_credentials WHERE provider=$1',[provider]);
 ensure(credential);
 let outcome='unavailable';
 const start=performance.now();
 try{
  const {verification:v}=await connect(pool,env);
  const observed=await verifySandbox(provider,provider==='stripe'?{secret:v.STRIPE_TEST_SECRET_KEY}:
   {clientId:v.PAYPAL_SANDBOX_CLIENT_ID,secret:v.PAYPAL_SANDBOX_SECRET},request);
  outcome=observed.id!==credential.account_id?'identity mismatch':
   provider==='stripe'&&!observed.chargesEnabled?'charges disabled':'verified';
 }catch{ /* Record only the bounded outcome. */ }
 const elapsed=Math.round(performance.now()-start);
 await pool.query('INSERT INTO wearable_draft.payment_checks(provider,revision,outcome,latency_ms) VALUES($1,$2,$3,$4)',
  [provider,credential.revision,outcome,elapsed]);
}
export async function health(pool){
 const checks=await pool.query(`SELECT p.provider,c.checked_at AS credential_check,
  last_probe.outcome,last_probe.latency_ms,last_probe.checked_at,rates.success_pct,rates.samples,
  last_delivery.seen,last_delivery.dead
  FROM (VALUES('stripe'),('paypal')) p(provider)
  LEFT JOIN wearable_draft.payment_credentials c ON c.provider=p.provider
  LEFT JOIN LATERAL (SELECT * FROM wearable_draft.payment_checks h WHERE h.provider=p.provider AND h.revision=c.revision
    ORDER BY checked_at DESC,id DESC LIMIT 1) last_probe ON true
  LEFT JOIN LATERAL (SELECT count(*) AS samples,round(100*avg((outcome='verified')::int),1) AS success_pct
    FROM wearable_draft.payment_checks h WHERE h.provider=p.provider AND h.revision=c.revision
    AND h.checked_at>=now()-interval '24 hours') rates ON true
  LEFT JOIN LATERAL (SELECT max(w.updated_at) FILTER(WHERE w.status='processed') AS seen,
    count(*) FILTER(WHERE w.status='dead') AS dead FROM sandbox_provider_deliveries w
    JOIN sandbox_payments s ON s.id=w.payment_id WHERE s.provider=p.provider) last_delivery ON true`);
 const {rows:[counts]}=await pool.query(`SELECT
  count(*) FILTER(WHERE state='pending' AND expires_at<=now()) AS expired,
  count(*) FILTER(WHERE state='authorized' AND (authorization_expires_at IS NULL OR authorization_expires_at<=now()+interval '24 hours')) AS holds,
  count(*) FILTER(WHERE refund_hold IS NOT NULL) AS refunds,
  count(*) FILTER(WHERE medusa_order_id IS NOT NULL AND
    ((state IN ('paid','refunded') AND synced_at IS NULL) OR refunded_minor>native_refunded OR
     (state='authorized' AND authorized_at IS NULL) OR (state='canceled' AND voided_at IS NULL))) AS sync
  FROM sandbox_payments`);
 const issues=await exceptions(pool);
 const rows=[];
 const add=(check,value,next)=>rows.push({check,value,next});
 for(const c of checks.rows){
  const label=c.provider+' / ';
  add(label+'credential check',c.credential_check,'Check the configured sandbox account.');
  add(label+'latest probe',c.outcome,c.checked_at?new Date(c.checked_at).toISOString():'Run a connection check.');
  add(label+'latency ms',c.latency_ms,'Includes local credential lookup.');
  add(label+'verified probes % (24h)',c.success_pct,c.samples+' checks on current credentials.');
  add(label+'last processed webhook',c.seen,'Confirm destination and signature with a fresh delivery.');
  add(label+'dead letters',c.dead,'Inspect delivery history before replay.');
 }
 add('Expired pending attempts',counts.expired,'Recheck provider status before retry.');
 add('Holds due within 24 hours or unknown',counts.holds,'Verify deadlines before capture or void.');
 add('Refund holds',counts.refunds,'Review approvals and uncertain responses.');
 add('Native sync pending',counts.sync,'Compare provider and Medusa receipts.');
 add('Reconciliation queue',issues.length,'Open reconciliation and review missing statements separately.');
 return rows;
}
