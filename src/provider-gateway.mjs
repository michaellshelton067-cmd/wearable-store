import {stripePayout} from './settlements.mjs';
import {disputeAdapter} from './provider-disputes.mjs';
import {createHash} from 'node:crypto';
import {stripeSandbox} from './stripe-sandbox.mjs';

const paypal='https://api-m.sandbox.paypal.com';
const stripe='https://api.stripe.com/v1';
const money=cents=>({currency_code:'USD',value:(cents/100).toFixed(2)});
const usd=(data,row)=>data?.currency_code==='USD'&&data.value===money(row.amount).value;
const requireMatch=ok=>{if(!ok)throw Error('Unexpected sandbox response');};
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);

export function sandboxGateway(env,fetchImpl=fetch){
 const key=env.STRIPE_TEST_SECRET_KEY;
 const client=env.PAYPAL_SANDBOX_CLIENT_ID;
 const secret=env.PAYPAL_SANDBOX_SECRET;
 const methods=[];
 if(/^sk_test_[A-Za-z0-9]+$/.test(key)&&/^pk_test_[A-Za-z0-9]+$/.test(env.STRIPE_TEST_PUBLIC_KEY))methods.push('stripe');
 if(valid(client)&&valid(secret))methods.push('paypal');
 async function send(url,options){
  const r=await fetchImpl(url,{...options,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  requireMatch(r.ok);
  return r.json();
 }
 async function pp(path,body,id){
  requireMatch(methods.includes('paypal'));
  const token=await send(paypal+'/v1/oauth2/token',{method:'POST',headers:{
   Authorization:'Basic '+Buffer.from(client+':'+secret).toString('base64'),
   'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials'});
  requireMatch(typeof token.access_token==='string'&&token.access_token.length>0);
  const headers={Authorization:'Bearer '+token.access_token,'Content-Type':'application/json',Prefer:'return=representation'};
  if(id)headers['PayPal-Request-Id']=id;
  return send(paypal+path,{headers,...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 }
 function st(path,body,id){
  requireMatch(methods.includes('stripe'));
  const headers={Authorization:'Bearer '+key};
  if(id)headers['Idempotency-Key']=id;
  return send(stripe+path,{headers,...(body?{method:'POST',body:new URLSearchParams(body)}:{})});
 }
 function checkOrder(order,row){
  const unit=order.purchase_units?.[0];
  requireMatch(valid(order.id)&&(!row.remote_id||order.id===row.remote_id)&&order.purchase_units?.length===1&&
   unit.reference_id===row.id&&usd(unit.amount,row));
  return unit;
 }
 function checkIntent(intent,row){
  requireMatch(intent.livemode===false&&intent.id===row.remote_id&&intent.amount===row.amount&&intent.currency==='usd');
 }
 return {methods,...disputeAdapter(st,pp),readPayout:stripePayout(st),
  async start(row,origin){
   if(row.provider==='stripe'){
    requireMatch(methods.includes('stripe'));
    const intent=row.remote_id?await st('/payment_intents/'+row.remote_id):await stripeSandbox({secretKey:key,fetchImpl}).createIntent({
     amountCents:row.amount,manual:row.manual_capture,idempotencyKey:createHash('sha256').update(row.id).digest('hex')});
    if(row.remote_id)checkIntent(intent,row);
    const clientSecret=intent.clientSecret??intent.client_secret;
    requireMatch(valid(intent.id)&&typeof clientSecret==='string'&&clientSecret.startsWith(intent.id+'_secret_'));
    return {remote:intent.id,publicKey:env.STRIPE_TEST_PUBLIC_KEY,clientSecret};
   }
   const back=origin+'/checkout?payment='+row.id;
   const order=row.remote_id?await pp('/v2/checkout/orders/'+row.remote_id):await pp('/v2/checkout/orders',{
    intent:'CAPTURE',purchase_units:[{reference_id:row.id,amount:money(row.amount)}],
    payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',
     return_url:back+'&approved=1',cancel_url:back+'&cancelled=1'}}}
   },row.id);
   checkOrder(order,row);
   const link=order.links?.find(x=>['payer-action','approve'].includes(x.rel));
   const url=new URL(link?.href);
   requireMatch(url.origin==='https://www.sandbox.paypal.com'&&!url.username&&!url.password);
   return {remote:order.id,approval:url.href};
  },
  async settle(row,action){
   requireMatch(row.provider==='stripe'&&row.medusa_order_id&&valid(row.remote_id)&&['capture','void'].includes(action));
   const path='/payment_intents/'+row.remote_id+'/'+(action==='capture'?'capture':'cancel');
   checkIntent(await st(path,action==='capture'?{amount_to_capture:String(row.amount)}:{},action+'-'+row.id),row);
  },
  async inspect(row,capture=false){
   requireMatch(valid(row.remote_id));
   if(row.provider==='stripe'){
    const intent=await st('/payment_intents/'+row.remote_id+'?expand[]=latest_charge');
    checkIntent(intent,row);
    if(row.medusa_order_id&&intent.status==='canceled')return {state:'canceled'};
    if(row.medusa_order_id&&intent.status==='requires_capture'){
     requireMatch(row.manual_capture&&intent.capture_method==='manual'&&intent.amount_capturable===row.amount&&intent.amount_received===0);
     const expires=intent.latest_charge?.payment_method_details?.card?.capture_before;
     return {state:'authorized',...(Number.isSafeInteger(expires)?{expires}: {})};
    }
    if(row.medusa_order_id&&intent.status!=='succeeded'){
     const recovery=intent.status==='requires_payment_method'?(intent.last_payment_error?'declined':'incomplete'):'processing';
     return {state:'pending',recovery};
    }
    if(intent.status!=='succeeded')return {state:'pending'};
    const charge=intent.latest_charge;
    requireMatch(intent.amount_received===row.amount&&charge?.livemode===false&&valid(charge.id)&&charge.captured===true&&charge.amount_captured===row.amount);
    if(row.medusa_order_id){
     requireMatch(Number.isSafeInteger(charge.amount_refunded)&&charge.amount_refunded>=row.refunded_minor&&charge.amount_refunded<=row.amount);
     return {state:charge.amount_refunded===row.amount?'refunded':'paid',capture:charge.id,refunded:charge.amount_refunded};
    }
    requireMatch([row.refunded_minor??0,row.amount].includes(charge.amount_refunded));
    return {state:charge.amount_refunded===row.amount?'refunded':'paid',capture:charge.id};
   }
   const path='/v2/checkout/orders/'+row.remote_id;
   let order=await pp(path);
   checkOrder(order,row);
   if(capture&&order.status==='APPROVED'){
    order=await pp(path+'/capture',{},'capture-'+row.id.replaceAll('-','').slice(0,28));
    checkOrder(order,row);
   }
   if(row.medusa_order_id&&order.status==='VOIDED')return {state:'canceled'};
   if(row.medusa_order_id&&order.status!=='COMPLETED')
    return {state:'pending',recovery:['CREATED','PAYER_ACTION_REQUIRED'].includes(order.status)?'awaiting_approval':'processing'};
   if(order.status!=='COMPLETED')return {state:'pending'};
   const captures=order.purchase_units[0].payments?.captures;
   const item=captures?.[0];
   requireMatch(captures?.length===1&&valid(item.id)&&usd(item.amount,row));
   if(item.status==='PENDING')return {state:'pending'};
   if(row.medusa_order_id&&item.status==='PARTIALLY_REFUNDED'){
    const refunds=order.purchase_units[0].payments.refunds;
    if(Array.isArray(refunds)&&refunds.length){
     const ids=new Set();
     let refunded=0;
     for(const refund of refunds){
      requireMatch(valid(refund.id)&&!ids.has(refund.id)&&refund.status==='COMPLETED'&&
       refund.amount?.currency_code==='USD'&&/^[0-9]+\.\d{2}$/.test(refund.amount.value));
      ids.add(refund.id);
      refunded+=Math.round(Number(refund.amount.value)*100);
     }
     requireMatch(refunded>0&&refunded>=row.refunded_minor&&refunded<row.amount);
     return {state:'paid',capture:item.id,refunded};
    }
   }
   requireMatch(item.status==='REFUNDED'||item.status===(row.refunded_minor?'PARTIALLY_REFUNDED':'COMPLETED'));
   return {state:item.status==='REFUNDED'?'refunded':'paid',capture:item.id};
  },
  async refund(row){
   requireMatch(valid(row.capture_id));
   if(row.provider==='stripe'){
    const r=row.refund_id?await st('/refunds/'+row.refund_id):
     await st('/refunds',{payment_intent:row.remote_id,amount:String(row.amount)},'refund-'+row.id);
    requireMatch(valid(r.id)&&r.payment_intent===row.remote_id&&r.currency==='usd'&&r.amount===row.amount&&['pending','succeeded'].includes(r.status));
    return {id:r.id,done:r.status==='succeeded'};
   }
   const r=row.refund_id?await pp('/v2/payments/refunds/'+row.refund_id):
    await pp('/v2/payments/captures/'+row.capture_id+'/refund',{amount:money(row.amount)},'refund-'+row.id.replaceAll('-','').slice(0,29));
   requireMatch(valid(r.id)&&usd(r.amount,row)&&['PENDING','COMPLETED'].includes(r.status));
   return {id:r.id,done:r.status==='COMPLETED'};
  },
  async verifyPayPal(headers,event){
   const sent=Date.parse(headers.get('paypal-transmission-time'));
   requireMatch(Number.isFinite(sent)&&Math.abs(Date.now()-sent)<=300000);
   const cert=headers.get('paypal-cert-url');
   requireMatch(valid(env.PAYPAL_SANDBOX_WEBHOOK_ID)&&/^https:\/\/api(?:-m)?\.sandbox\.paypal\.com\/v1\/notifications\/certs\/[\w-]+$/.test(cert));
   const check=await pp('/v1/notifications/verify-webhook-signature',{
    webhook_id:env.PAYPAL_SANDBOX_WEBHOOK_ID,webhook_event:event,cert_url:cert,
    auth_algo:headers.get('paypal-auth-algo'),transmission_id:headers.get('paypal-transmission-id'),
    transmission_sig:headers.get('paypal-transmission-sig'),transmission_time:headers.get('paypal-transmission-time')
   });
   requireMatch(check.verification_status==='SUCCESS');
  }
 };
}
