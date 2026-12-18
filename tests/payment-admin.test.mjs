import test from 'node:test';
import assert from 'node:assert/strict';
import {verifySandbox} from '../src/payment-admin.mjs';
test('Stripe refuses live keys before network and restricts verification to the account endpoint',async()=>{
 let calls=0;
 const request=async(url,options)=>{
  calls++;
  assert.equal(url,'https://api.stripe.com/v1/account');
  assert.equal(options.redirect,'error');
  return Response.json({object:'account',id:'acct_demo',charges_enabled:true,email:'sensitive'});
 };
 await assert.rejects(verifySandbox('stripe',{secret:'sk_live_'+ 'a'.repeat(25)},request));
 assert.equal(calls,0);
 assert.deepEqual(await verifySandbox('stripe',{secret:'sk_test_'+'a'.repeat(25)},request),{id:'acct_demo',chargesEnabled:true});
});
test('PayPal verifies sandbox app without returning tokens or upstream errors',async()=>{
 const keys={clientId:'x'.repeat(30),secret:'y'.repeat(30)};
 assert.deepEqual(await verifySandbox('paypal',keys,async(url,options)=>{
  assert.equal(url,'https://api-m.sandbox.paypal.com/v1/oauth2/token');
  assert.equal(options.redirect,'error');
  assert.equal(options.body,'grant_type=client_credentials');
  return Response.json({app_id:'APP-123',access_token:'private'});
 }),{id:'APP-123'});
 await assert.rejects(verifySandbox('paypal',keys,async()=>new Response('private',{status:401})),/^Error: Verification failed$/);
});
