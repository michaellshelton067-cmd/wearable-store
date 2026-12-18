import {createHash,randomUUID} from 'node:crypto';
import {ensure,audit} from './payment-staff.mjs';

export async function manualReceipts(pool,transaction,actor,input){
 const {id,action,amount,reference,order}=input;
 if(action==='receipts')return (await pool.query(`SELECT c.order_number,c.method,r.id,r.status,r.amount,r.maker,r.reviewer,r.recorded_at
  FROM wearable_draft.manual_choices c LEFT JOIN wearable_draft.manual_receipts r ON c.order_id=r.order_id
  ORDER BY c.created_at DESC`)).rows;
 return transaction(pool,async c=>{
  if(action==='receipt'){
   ensure(Number.isSafeInteger(amount)&&amount>=50&&amount<=99999999&&Number.isSafeInteger(order)&&order>0);
   ensure(typeof reference==='string'&&/^test_[A-Za-z0-9_-]{12,90}$/.test(reference)&&!/\d{13}/.test(reference));
   const key=randomUUID();
   const choice=await c.query('SELECT order_id FROM wearable_draft.manual_choices WHERE order_number=$1 FOR UPDATE',[order]);
   ensure(choice.rowCount===1);
   await c.query(`INSERT INTO wearable_draft.manual_receipts(id,order_id,amount,proof_hash,maker,status)
    VALUES($1,$2,$3,$4,$5,'requested')`,[key,choice.rows[0].order_id,amount,createHash('sha256').update(reference).digest('hex'),actor]);
   await audit(c,actor,action,key,'requested');
   return [{id:key,status:'requested'}];
  }
  const status=action==='approveReceipt'?'verified':'rejected';
  if(status==='verified')ensure(input.confirm===true&&typeof reference==='string'&&Number.isSafeInteger(amount));
  const result=await c.query(`UPDATE wearable_draft.manual_receipts SET reviewer=$2,status=$3
    WHERE id=$1 AND maker<>$2 AND status='requested'
    AND ($3='rejected' OR (amount=$4 AND proof_hash=$5))`,[id,actor,status,amount??null,createHash('sha256').update(reference??'').digest('hex')]);
  ensure(result.rowCount===1);
  await audit(c,actor,action,id,status);
  return [{id,status}];
 });
}

export async function syncManualReceipt(pool,transaction,id,apply){
 return transaction(pool,async c=>{
  const {rows:[item]}=await c.query(`SELECT r.*,m.customer_id,m.order_number FROM wearable_draft.manual_receipts r
   JOIN wearable_draft.manual_choices m ON m.order_id=r.order_id WHERE r.id=$1 FOR UPDATE OF r`,[id]);
  ensure(item?.reviewer&&item.maker!==item.reviewer);
  if(item.status==='recorded')return 'duplicate';
  ensure(item.status==='verified');
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[item.order_id]);
  ensure(!(await c.query('SELECT FROM sandbox_payments WHERE medusa_order_id=$1 AND provider IS NOT NULL',[item.order_id])).rowCount);
  await apply({phase:'capture',orderId:item.order_id,customerId:item.customer_id,number:Number(item.order_number),
   currency:'usd',amount:item.amount,previous:0,refunded:0,marker:'manual_'+id});
  await c.query("UPDATE wearable_draft.manual_receipts SET status='recorded',recorded_at=now() WHERE id=$1",[id]);
  await audit(c,item.reviewer,'receipt_sync',id,'recorded');
  return 'recorded';
 });
}
