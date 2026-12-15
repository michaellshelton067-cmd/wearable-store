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
 const h=new Headers({'paypal-cert-url':'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1'});
 await gateway.verifyPayPal(h,{});
 check='FAILURE';
 await assert.rejects(gateway.verifyPayPal(h,{}));
});
