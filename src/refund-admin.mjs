import {createHash,timingSafeEqual} from 'node:crypto';
import {checkoutGateway} from './gateway-config.mjs';

export const reasons=['duplicate','customer_request','order_cancelled','quality_issue'];
function requireValid(ok){if(!ok)throw Error('Refund rejected');}
function roster(env){
 if(env.PAYMENT_SETTINGS_SOURCE!=='admin'||!env.PAYMENT_REFUND_STAFF)return [];
 try{
  const records=JSON.parse(env.PAYMENT_REFUND_STAFF);
  requireValid(Array.isArray(records)&&records.length>=2&&records.length<=100);
  for(const {id,digest,limit,permission} of records){
   requireValid(typeof id==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(id)&&typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest)&&
    Number.isSafeInteger(limit)&&limit>0&&limit<=99999999&&['request','review'].includes(permission));
  }
  requireValid(new Set(records.map(x=>x.id)).size===records.length&&new Set(records.map(x=>x.digest)).size===records.length);
  requireValid(new Set(records.map(x=>x.permission)).size===2);
  return records;
 }catch{return [];}
}
function authenticate(staff,token,permission){
 requireValid(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token));
 const hashed=createHash('sha256').update(token).digest();
 const actor=staff.find(s=>timingSafeEqual(Buffer.from(s.digest,'hex'),hashed));
 requireValid(actor?.permission===permission);
 return actor;
}
async function audit(c,request,actor,action){
 await c.query('INSERT INTO sandbox_refund_audit(refund_id,actor,action) VALUES($1,$2,$3)',[request.id,actor.id,action]);
 await c.query('INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,$2)',[request.payment_id,'refund.'+action]);
}
export function refundAdmin(pool,transaction,env=process.env,fetchImpl=fetch){
 const staff=roster(env);
 async function overview(id){
  if(!staff.length)return null;
  const result=await pool.query(`SELECT p.captured_lines,p.state,p.synced_at,
   coalesce((SELECT json_agg(n) FROM (SELECT id,amount,created_at FROM sandbox_credit_notes WHERE payment_id=p.id ORDER BY cumulative) n),'[]') AS credits,p.native_refunded,p.medusa_order_id,p.amount,p.refunded_minor,p.refund_hold,p.capture_id IS NOT NULL AS captured,
   coalesce((SELECT json_agg(r ORDER BY r.created_at DESC) FROM
    (SELECT id,line_id,amount,reason,status,requester,reviewer,created_at FROM sandbox_refund_requests WHERE payment_id=p.id) r),'[]') AS requests
   FROM sandbox_payments p WHERE p.id=$1`,[id]);
  const row=result.rows[0];
  if(!row)return null;
  const remaining=(!row.medusa_order_id||(row.synced_at&&row.native_refunded===row.refunded_minor))&&row.state==='paid'&&row.captured&&!row.refund_hold?row.amount-row.refunded_minor:0;
  return {remaining,lines:row.captured_lines,credits:row.credits,requests:row.requests,hold:row.refund_hold,reasons};
 }
 async function change(id,{action,requestId,amount,reason,token,lineId=null},staffId){
  requireValid(['request','approve','reject','retry'].includes(action));
  requireValid(typeof requestId==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId));
  const actor=authenticate(staff,token,action==='request'?'request':'review');
  if(staffId!==undefined)requireValid(actor.id===staffId);
  const reserve=await transaction(pool,async c=>{
   const p=(await c.query('SELECT * FROM sandbox_payments WHERE id=$1 FOR UPDATE',[id])).rows[0];
   const prior=(await c.query('SELECT * FROM sandbox_refund_requests WHERE id=$1',[requestId])).rows[0];
   requireValid(p&&(!prior||prior.payment_id===p.id));
   if(action==='request'){
    requireValid(Number.isSafeInteger(amount)&&amount>0&&amount<=actor.limit&&reasons.includes(reason));
    if(prior){
     requireValid(prior.requester===actor.id&&prior.amount===amount&&prior.reason===reason&&prior.line_id===lineId);
     return false;
    }
    requireValid((!p.medusa_order_id||(p.synced_at&&p.native_refunded===p.refunded_minor))&&p.state==='paid'&&p.capture_id&&p.remote_id&&!p.refund_hold&&amount<=p.amount-p.refunded_minor);
    if(lineId!==null){
     const line=p.captured_lines.find(item=>item.id===lineId);
     requireValid(p.medusa_order_id&&line&&Number.isSafeInteger(line.amount));
     const used=await c.query("SELECT coalesce(sum(amount),0) AS total FROM sandbox_refund_requests WHERE payment_id=$1 AND line_id=$2 AND status<>'rejected'",[id,lineId]);
     requireValid(Number(used.rows[0].total)+amount<=line.amount);
    }
    const request=(await c.query(`INSERT INTO sandbox_refund_requests(id,payment_id,amount,reason,requester,status,line_id)
     VALUES($1,$2,$3,$4,$5,'requested',$6) RETURNING *`,[requestId,id,amount,reason,actor.id,lineId])).rows[0];
    await c.query('UPDATE sandbox_payments SET refund_hold=$2,updated_at=now() WHERE id=$1',[id,requestId]);
    await audit(c,request,actor,'requested');
    return false;
   }
   requireValid(prior&&prior.requester!==actor.id&&prior.amount<=actor.limit);
   if(prior.status==='completed'&&action!=='reject')return false;
   requireValid(p.refund_hold===requestId);
   if(action==='reject'){
    requireValid(prior.status==='requested');
    await c.query("UPDATE sandbox_refund_requests SET status='rejected',reviewer=$2 WHERE id=$1",[requestId,actor.id]);
    await c.query('UPDATE sandbox_payments SET refund_hold=null,updated_at=now() WHERE id=$1',[id]);
    await audit(c,prior,actor,'rejected');
    return false;
   }
   requireValid(p.state==='paid'&&prior.amount<=p.amount-p.refunded_minor);
   if(prior.status==='processing'){
    requireValid(action==='retry'&&prior.reviewer===actor.id);
    return true;
   }
   requireValid(action==='approve'&&prior.status==='requested');
   await c.query("UPDATE sandbox_refund_requests SET status='processing',reviewer=$2,started_at=now() WHERE id=$1",[requestId,actor.id]);
   await audit(c,prior,actor,'approved');
   return true;
  });
  if(reserve){
   await transaction(pool,async c=>{
    const p=(await c.query('SELECT * FROM sandbox_payments WHERE id=$1 FOR UPDATE',[id])).rows[0];
    const r=(await c.query('SELECT * FROM sandbox_refund_requests WHERE id=$1',[requestId])).rows[0];
    if(r.status==='completed')return true;
    requireValid(p.state==='paid'&&p.refund_hold===r.id&&r.status==='processing'&&r.amount<=p.amount-p.refunded_minor);
    requireValid(r.provider_ref||Date.now()-r.started_at.getTime()<1800000);
    try{
     const {gateway}=await checkoutGateway(c,env,fetchImpl);
     const operation=createHash('sha256').update('admin-refund:'+p.id+':'+r.id).digest('hex');
     const result=await gateway.refund({...p,id:operation,amount:r.amount,refund_id:r.provider_ref});
     requireValid(!r.provider_ref||result.id===r.provider_ref);
     await c.query('UPDATE sandbox_refund_requests SET provider_ref=$2,status=$3 WHERE id=$1',
      [r.id,result.id,result.done?'completed':'processing']);
     if(result.done)await c.query(`UPDATE sandbox_payments SET refunded_minor=refunded_minor+$2,
      state=CASE WHEN refunded_minor+$2=amount THEN 'refunded' ELSE 'paid' END,
      refund_hold=null,updated_at=now() WHERE id=$1`,[id,r.amount]);
     await audit(c,r,actor,result.done?'completed':'pending');
    }catch{
     await audit(c,r,actor,'uncertain');
     return false;
    }
    return true;
   }).then(requireValid);
  }
  return overview(id);
 }
 return {change,overview};
}
