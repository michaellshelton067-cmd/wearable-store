import {sandboxCheckout,stripeSandboxSession,verifyStripeEvent,sandboxStore} from '../src/sandbox-payments.mjs';
import {emailSandbox,shippingQuote} from '../src/sandbox-services.mjs';
import {createHmac} from 'node:crypto';
import test from 'node:test';import assert from 'node:assert/strict';
const input={reference:'TEST-1',items:[{id:'gold',size:6,qty:2}],amount_cents:1};
test('sandbox pricing is server-derived and live keys are rejected before network calls',async()=>{
 assert.equal(sandboxCheckout(input).amount_cents,99800);
 await assert.rejects(stripeSandboxSession(input,{env:{PAYMENT_SANDBOX_ENABLED:'true',STRIPE_TEST_SECRET_KEY:'sk_live_x'},fetchImpl:()=>assert.fail('network called')}));
 const d=await stripeSandboxSession(input,{env:{PAYMENT_SANDBOX_ENABLED:'true',STRIPE_TEST_SECRET_KEY:'sk_test_example'},fetchImpl:async(url,opts)=>{assert.equal(url,'https://api.stripe.com/v1/checkout/sessions');assert.equal(opts.body.get('line_items[0][price_data][unit_amount]'),'49900');assert.ok(opts.headers['Idempotency-Key']);return Response.json({livemode:false,id:'cs_test_example',url:'https://checkout.stripe.com/c/pay/test'});}});
 assert.equal(d.live_payment_enabled,false);assert.equal(d.fulfillment_enabled,false);
});
test('webhook signature uses raw bytes and rejects replay window and live events',()=>{
 const secret='whsec_example',now=1800000000000,t=now/1000;
 const raw=Buffer.from(JSON.stringify({id:'evt_test',type:'checkout.session.completed',livemode:false,data:{object:{id:'cs_test_example'}}}));
 const sig='t='+t+',v1='+createHmac('sha256',secret).update(t+'.').update(raw).digest('hex');
 assert.equal(verifyStripeEvent(raw,sig,secret,now).object_id,'cs_test_example');
 assert.throws(()=>verifyStripeEvent(raw,sig,secret,now+301000));
 assert.throws(()=>verifyStripeEvent(Buffer.concat([raw,Buffer.from(' ')]),sig,secret,now));
});
test('sandbox event store distinguishes duplicate delivery without fulfillment',async()=>{
 let calls=0;const s=sandboxStore({query:async(sql)=>{assert.match(sql,/ON CONFLICT\(event_id\) DO NOTHING/);return {rowCount:++calls===1?1:0};}});
 const e={id:'evt_test',type:'checkout.session.completed',object_id:'cs_test_example'};
 assert.equal((await s.ingest(e)).duplicate,false);const r=await s.ingest(e);assert.equal(r.duplicate,true);assert.equal(r.fulfillment_enabled,false);
});
test('email sandbox cannot send to a customer supplied recipient',async()=>{
 const result=await emailSandbox({reference:'TEST',template:'order_confirmation',to:'customer@example.invalid'},{env:{EMAIL_SANDBOX_ENABLED:'true',RESEND_TEST_API_KEY:'re_test_example'},fetchImpl:async(url,opts)=>{assert.equal(url,'https://api.resend.com/emails');assert.deepEqual(JSON.parse(opts.body).to,['delivered@resend.dev']);return Response.json({id:'test-message'});}});
 assert.equal(result.real_recipient,false);assert.equal(result.production_send_enabled,false);
});
test('shipping estimate is explicitly unverified and cannot buy labels',()=>{
 const i={country:'US',postal_code:'63101',quantity:1};assert.equal(shippingQuote(i,{}).mode,'not_configured');
 const r=shippingQuote(i,{DRAFT_SHIPPING_FLAT_CENTS:'500'});assert.equal(r.quotes[0].amount_cents,500);assert.equal(r.label_enabled,false);assert.throws(()=>shippingQuote({...i,country:'XX'},{}));
});
