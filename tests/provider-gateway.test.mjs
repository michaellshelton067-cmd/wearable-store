import test from 'node:test';
import assert from 'node:assert/strict';
import {sandboxGateway} from '../src/provider-gateway.mjs';
import {paymentsEnabled} from '../src/provider-payments.mjs';
const env={STRIPE_TEST_PUBLIC_KEY:'pk_test_fixture',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',
 PAYPAL_SANDBOX_CLIENT_ID:'fixture',PAYPAL_SANDBOX_SECRET:'fixture',PAYPAL_SANDBOX_WEBHOOK_ID:'WH1'};
const row={id:'ced4ec00-bfa4-47ea-9305-b31d50c83735',provider:'stripe',amount:1234};
test('payment gate requires every opt-in, rejects public networking and excludes Stripe live keys',()=>{
 const flags={PAYMENTS_SANDBOX_ENABLED:'true',CUSTOMER_AUTH_ENABLED:'true',CHECKOUT_SANDBOX_ENABLED:'true'};
 assert.equal(paymentsEnabled(flags),true);
 for(const name of Object.keys(flags))assert.equal(paymentsEnabled({...flags,[name]:'false'}),false);
 assert.equal(paymentsEnabled({...flags,RAILWAY_PUBLIC_DOMAIN:'public'}),false);
 assert.deepEqual(sandboxGateway({...env,STRIPE_TEST_PUBLIC_KEY:'pk_live_no'}).methods,['paypal']);
 assert.deepEqual(sandboxGateway({...env,STRIPE_TEST_SECRET_KEY:'sk_live_no'}).methods,['paypal']);
});
test('Stripe dynamic methods, exact charge reconciliation and full refund',async()=>{
 let cents=1234;
 const gateway=sandboxGateway(env,async(url,o)=>{
  assert.equal(o.redirect,'error');
  assert.equal(new URL(url).origin,'https://api.stripe.com');
  if(url.endsWith('/refunds')){
   assert.equal(o.body.get('amount'),'1234');
   assert.equal(o.headers['Idempotency-Key'],'refund-'+row.id);
   return Response.json({id:'re_fixture',payment_intent:'pi_fixture',amount:1234,currency:'usd',status:'succeeded'});
  }
  if(o.method==='POST'){
   assert.equal(o.body.get('automatic_payment_methods[enabled]'),'true');
   assert.equal(o.body.has('payment_method_types[]'),false);
  }
  return Response.json({id:'pi_fixture',amount:1234,currency:'usd',livemode:false,status:'succeeded',
   client_secret:'pi_fixture_secret_test',amount_received:cents,latest_charge:{id:'ch_1',captured:true,amount_captured:1234,amount_refunded:0,livemode:false}});
 });
 assert.equal((await gateway.start(row)).publicKey,env.STRIPE_TEST_PUBLIC_KEY);
 const paid={...row,remote_id:'pi_fixture',capture_id:'ch_1'};
 assert.deepEqual(await gateway.inspect(paid),{state:'paid',capture:'ch_1'});
 assert.equal((await gateway.refund(paid)).done,true);
 cents++;
 await assert.rejects(gateway.inspect(paid));
});
test('PayPal pins sandbox, verifies approval host, order, capture, signature and refund',async()=>{
 const amount={currency_code:'USD',value:'12.34'};
 const pp={...row,provider:'paypal'};
 let approval='https://www.sandbox.paypal.com/checkoutnow?token=fixture',check='SUCCESS';
 const gateway=sandboxGateway(env,async(url,o)=>{
  assert.equal(new URL(url).origin,'https://api-m.sandbox.paypal.com');
  assert.equal(o.redirect,'error');
  if(url.endsWith('/token'))return Response.json({access_token:'temporary'});
  if(url.endsWith('/verify-webhook-signature'))return Response.json({verification_status:check});
  if(url.endsWith('/refund'))return Response.json({id:'REFUND',amount,status:'COMPLETED'});
  const captured=url.endsWith('/capture');
  if(url.endsWith('/orders')){
   const input=JSON.parse(o.body);
   assert.deepEqual(input.purchase_units[0].amount,amount);
   assert.equal(input.payment_source.paypal.experience_context.return_url,'https://localhost/checkout?payment='+row.id+'&approved=1');
  }
  return Response.json({id:'ORDER',status:captured?'COMPLETED':'APPROVED',links:[{rel:'payer-action',href:approval}],
   purchase_units:[{reference_id:row.id,amount,payments:{captures:[{id:'CAPTURE',amount,status:'COMPLETED'}]}}]});
 });
 assert.equal((await gateway.start(pp,'https://localhost')).approval,approval);
 approval='https://www.paypal.com/live';
 await assert.rejects(gateway.start(pp,'https://localhost'));
 const order={...pp,remote_id:'ORDER'};
 assert.deepEqual(await gateway.inspect(order,true),{capture:'CAPTURE',state:'paid'});
 await assert.rejects(gateway.inspect({...order,amount:500},true));
 assert.equal((await gateway.refund({...order,capture_id:'CAPTURE'})).done,true);
 const h=new Headers({'paypal-transmission-time':new Date().toISOString(),'paypal-cert-url':'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1'});
 await gateway.verifyPayPal(h,{});
 const stale=new Headers(h);
 stale.set('paypal-transmission-time',new Date(Date.now()-360000).toISOString());
 await assert.rejects(gateway.verifyPayPal(stale,{}));
 check='FAILURE';
 await assert.rejects(gateway.verifyPayPal(h,{}));
});

test('manual Stripe intent requires full authorization and separate idempotent capture or void',async()=>{
 const calls=[];
 const base={id:'pi_hold',livemode:false,currency:'usd',amount:1234,client_secret:'pi_hold_secret_fixture'};
 let result={...base,status:'requires_capture',capture_method:'manual',amount_capturable:1234,amount_received:0};
 const gateway=sandboxGateway(env,async(url,options)=>{
  calls.push({url,...options});
  return Response.json(result);
 });
 const linked={...row,medusa_order_id:'order_fixture',manual_capture:true};
 const {remote}=await gateway.start(linked);
 assert.equal(calls[0].body.get('capture_method'),'manual');
 const p={...linked,remote_id:remote};
 assert.deepEqual(await gateway.inspect(p),{state:'authorized'});
 result.amount_capturable=1200;
 await assert.rejects(gateway.inspect(p));
 result.amount_capturable=1234;
 await gateway.settle(p,'capture');
 await gateway.settle(p,'capture');
 assert.equal(calls.at(-1).headers['Idempotency-Key'],calls.at(-2).headers['Idempotency-Key']);
 assert.equal(calls.at(-1).body.get('amount_to_capture'),'1234');
 await gateway.settle(p,'void');
 assert.ok(calls.at(-1).url.endsWith('/cancel'));
 result={...base,status:'canceled'};
 assert.deepEqual(await gateway.inspect(p),{state:'canceled'});
});

test('a linked PayPal refund snapshot requires distinct completed USD refunds and cannot regress',async()=>{
 const amount={currency_code:'USD',value:'12.34'};
 const refunds=[{id:'R1',status:'COMPLETED',amount:{currency_code:'USD',value:'2.34'}}];
 const unit={reference_id:row.id,amount,payments:{captures:[{id:'C1',status:'PARTIALLY_REFUNDED',amount}],refunds}};
 const gateway=sandboxGateway(env,async url=>Response.json(url.endsWith('/token')?{access_token:'fixture'}:
  {id:'P1',status:'COMPLETED',purchase_units:[unit]}));
 const linked={...row,provider:'paypal',medusa_order_id:'order_demo',remote_id:'P1',refunded_minor:0};
 assert.deepEqual(await gateway.inspect(linked),{state:'paid',capture:'C1',refunded:234});
 await assert.rejects(gateway.inspect({...linked,refunded_minor:400}));
 refunds.push(refunds[0]);
 await assert.rejects(gateway.inspect(linked));
});

test('recovery exposes a bounded classification and provider-supplied capture deadline',async()=>{
 const linked={...row,remote_id:'pi_hold',medusa_order_id:'order_demo',manual_capture:true};
 const intent={id:linked.remote_id,amount:1234,currency:'usd',livemode:false,status:'requires_payment_method',
  last_payment_error:{message:'private provider details'}};
 const gateway=sandboxGateway(env,async()=>Response.json(intent));
 assert.deepEqual(await gateway.inspect(linked),{state:'pending',recovery:'declined'});
 intent.status='processing';
 assert.deepEqual(await gateway.inspect(linked),{state:'pending',recovery:'processing'});
 Object.assign(intent,{status:'requires_capture',amount_capturable:1234,amount_received:0,capture_method:'manual',
  latest_charge:{payment_method_details:{card:{capture_before:1900000000}}}});
 assert.deepEqual(await gateway.inspect(linked),{state:'authorized',expires:1900000000});
});
