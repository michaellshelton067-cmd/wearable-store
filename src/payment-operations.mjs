import {manualReceipts} from './manual-receipts.mjs';
import {paymentReport} from './payment-reports.mjs';
import {notices} from './payment-notices.mjs';
import {health,probe} from './payment-health.mjs';
import {payouts,exceptions,savePayout,exportLedger} from './settlements.mjs';
import {randomUUID} from 'node:crypto';
import {checkoutGateway} from './gateway-config.mjs';
import {audit,ensure,paymentIdentity} from './payment-staff.mjs';

const permissions={receipts:'receipts',receipt:'collect',approveReceipt:'confirm',rejectReceipt:'confirm',report:'reports',audit:'audit',notices:'notices',acknowledge:'notices',health:'health',probe:'health',payouts:'finance',exceptions:'finance',statement:'settle',payout:'settle',ledger:'export',cases:'disputes',refresh:'disputes',attach:'evidence',submit:'submit'};
const sensitive=new Set(['attach','submit','payout','statement','ledger','retain','receipt','approveReceipt','rejectReceipt']);
permissions.retain='retention';
const id=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const cases=async pool=>(await pool.query(`SELECT d.id,d.provider,d.reference,d.payment_id,p.order_number,d.state,d.amount,d.currency,
 d.reason,d.deadline,d.submission,d.revision,d.checked_at,
 CASE WHEN d.state='response' AND deadline IS NULL THEN 'Check provider deadline'
 WHEN d.state='response' AND deadline<=now() THEN 'Deadline passed'
 WHEN d.state='response' AND deadline<=now()+interval '3 days' THEN 'Due within 72 hours'
 WHEN d.submission='sending' THEN 'Confirm evidence at provider' END AS alert
 FROM wearable_draft.payment_disputes d JOIN sandbox_payments p ON p.id=d.payment_id
 ORDER BY (d.state='response') DESC,deadline ASC NULLS LAST,d.id`)).rows;

export function paymentOperations(pool,transaction,env=process.env,connect=checkoutGateway,request=fetch){
 return async(input,headers,ip)=>{
  const {action,id:key,provider,reference,revision}=input;
  ensure(Object.hasOwn(permissions,action)&&env.PAYMENT_SETTINGS_SOURCE==='admin');
  const actor=paymentIdentity(env,headers,ip,permissions[action],sensitive.has(action));
  const target=id(key)?key:null;
  const log=(result,db=pool,t=target)=>audit(db,actor,action,t,result);
  await log('requested');
  try{
   let rows;
   if(['receipts','receipt','approveReceipt','rejectReceipt'].includes(action))rows=await manualReceipts(pool,transaction,actor,input);
   if(action==='report')rows=await paymentReport(pool,input);
   if(action==='retain')rows=await transaction(pool,async c=>{
    const checks=await c.query("DELETE FROM wearable_draft.payment_checks WHERE checked_at<now()-interval '90 days'");
    const receipts=await c.query("UPDATE wearable_draft.payment_disputes SET receipt=null WHERE receipt IS NOT NULL AND state IN ('won','lost','closed') AND checked_at<now()-interval '30 days'");
    const links=await c.query("UPDATE sandbox_payments SET access_hash=null WHERE access_hash IS NOT NULL AND access_until<=now()");
    return [{expired_checks:checks.rowCount,closed_receipts:receipts.rowCount,expired_links:links.rowCount}];
   });
   if(action==='audit')rows=(await pool.query('SELECT actor,action,target,result,created_at FROM wearable_draft.payment_staff_events ORDER BY id DESC LIMIT 200')).rows;
   if(action==='notices'||action==='acknowledge')rows=await notices(pool,transaction,actor,action==='acknowledge'?input.notice:undefined);
   if(action==='probe')await probe(pool,provider,connect,env,request);
   if(action==='health'||action==='probe')rows=await health(pool);
   if(action==='payouts')rows=await payouts(pool);
   if(action==='exceptions')rows=await exceptions(pool);
   if(action==='ledger'){
    ensure(target&&env.PAYMENT_EXPORT_ENABLED==='true');
    const csv=await exportLedger(pool,key);
    await log('completed');
    return {csv};
   }
   if(action==='statement'||action==='payout'){
    const api=action==='payout';
    const statement=api?await (await connect(pool,env)).gateway.readPayout(reference):input.statement;
    ensure(api||statement.provider==='paypal');
    const saved=await savePayout(pool,transaction,actor,statement,api?'sandbox API':'staff statement');
    rows=[{payout_id:saved}];
   }
   if(action==='cases')rows=await cases(pool);
   if(action==='refresh'){
    const {gateway}=await connect(pool,env);
    await transaction(pool,async c=>{
     await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))',[provider+':'+reference]);
     const d=await gateway.readDispute(provider,reference);
     const p=(await c.query('SELECT id,amount,currency FROM sandbox_payments WHERE provider=$1 AND capture_id=$2',[provider,d.capture])).rows[0];
     ensure(p&&p.amount>=d.amount&&p.currency===d.currency);
     const saved=await c.query(`INSERT INTO wearable_draft.payment_disputes AS old
      (id,payment_id,provider,reference,amount,currency,reason,state,deadline)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT(provider,reference) DO UPDATE SET state=excluded.state,deadline=excluded.deadline,
       checked_at=now(),revision=old.revision+1 WHERE old.payment_id=excluded.payment_id
       AND old.amount=excluded.amount AND (old.state IN ('response','review') OR old.state=excluded.state)
      RETURNING id`,[randomUUID(),p.id,provider,reference,d.amount,d.currency,d.reason,d.state,d.deadline]);
     ensure(saved.rowCount);
     await log(d.state,c,saved.rows[0].id);
    });
   }
   if(action==='attach'){
    ensure(target&&typeof input.receipt==='string'&&/^file_[a-zA-Z0-9]{1,100}$/.test(input.receipt));
    await transaction(pool,async c=>{
     const saved=await c.query(`UPDATE wearable_draft.payment_disputes SET receipt=$3,submission='prepared',revision=revision+1
       WHERE id=$1 AND revision=$2 AND provider='stripe' AND state='response' AND deadline>now()
       AND (submission IS NULL OR submission='prepared')`,[key,revision,input.receipt]);
     ensure(saved.rowCount);
     await log('prepared',c);
    });
   }
   if(action==='submit'){
    ensure(target&&input.confirm===true);
    const {gateway}=await connect(pool,env);
    const item=await transaction(pool,async c=>{
     const saved=await c.query(`UPDATE wearable_draft.payment_disputes SET submission='sending',started_at=coalesce(started_at,now()),revision=revision+1
       WHERE id=$1 AND revision=$2 AND provider='stripe' AND state='response' AND deadline>clock_timestamp()
       AND (submission='prepared' OR (submission='sending' AND started_at>now()-interval '30 minutes')) RETURNING *`,[key,revision]);
     ensure(saved.rowCount);
     await log('reserved',c);
     return saved.rows[0];
    });
    await transaction(pool,async c=>{
     const current=(await c.query('SELECT * FROM wearable_draft.payment_disputes WHERE id=$1 FOR UPDATE',[key])).rows[0];
     ensure(current.revision===item.revision&&current.submission==='sending');
     const d=await gateway.readDispute(item.provider,item.reference);
     const {rowCount}=await c.query('SELECT 1 FROM sandbox_payments WHERE id=$1 AND capture_id=$2',[item.payment_id,d.capture]);
     ensure(rowCount&&d.state==='response'&&d.deadline>Date.now()&&d.amount===item.amount&&d.currency===item.currency);
     await gateway.submitReceipt(item);
     await c.query("UPDATE wearable_draft.payment_disputes SET submission='confirmed',revision=revision+1 WHERE id=$1",[key]);
     await log('confirmed',c);
    });
   }
   await log('completed');
   return {rows:rows??[]};
  }catch{
   await log('review');
   throw Error('Payment operation incomplete');
  }
 };
}
