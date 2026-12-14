import test from 'node:test';
import assert from 'node:assert/strict';
import {stripeSandbox} from '../src/stripe-sandbox.mjs';
test('live keys rejected',()=>assert.throws(()=>stripeSandbox({secretKey:'sk_live_fixture'})));
test('sandbox intent request carries idempotency key',async()=>{const key='a'.repeat(64);const adapter=stripeSandbox({secretKey:'sk_test_fixture',fetchImpl:async(url,options)=>{assert.equal(url,'https://api.stripe.com/v1/payment_intents');assert.equal(options.headers['Idempotency-Key'],key);assert.equal(options.body.get('amount'),'1000');return {ok:true,json:async()=>({id:'pi_fixture',amount:1000,currency:'usd',livemode:false,status:'requires_payment_method',client_secret:'fixture'})};}});assert.equal((await adapter.createIntent({amountCents:1000,idempotencyKey:key})).id,'pi_fixture');});
test('live response rejected',async()=>{const adapter=stripeSandbox({secretKey:'sk_test_fixture',fetchImpl:async()=>({ok:true,json:async()=>({livemode:true})})});await assert.rejects(()=>adapter.createIntent({amountCents:1000,idempotencyKey:'a'.repeat(64)}));});
