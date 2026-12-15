import test from 'node:test';
import assert from 'node:assert/strict';
import {medusaCustomerIdentity} from '../src/medusa-customer-identity.mjs';
test('identity obtained from authenticated profile',async()=>{const adapter=medusaCustomerIdentity({baseUrl:'https://medusa.example',publishableKey:'pk_fixture',fetchImpl:async(url,options)=>{if(url.pathname==='/auth/customer/emailpass')return {ok:true,json:async()=>({token:'fixture'})};assert.equal(url.pathname,'/store/customers/me');assert.equal(options.headers.Authorization,'Bearer fixture');return {ok:true,json:async()=>({customer:{id:'cus_fixture'}})};}});assert.deepEqual(await adapter.verifyCredentials({email:'fixture@example.com',password:'fixture',customerId:'untrusted'}),{verified:true,customerId:'cus_fixture',accessToken:'fixture'});});
test('invalid credentials fail closed',async()=>{const adapter=medusaCustomerIdentity({baseUrl:'https://medusa.example',publishableKey:'pk_fixture',fetchImpl:async()=>({ok:false})});assert.equal(await adapter.verifyCredentials({email:'fixture@example.com',password:'fixture'}),null);});
test('insecure remote URL rejected',()=>assert.throws(()=>medusaCustomerIdentity({baseUrl:'http://medusa.example',publishableKey:'fixture'})));
test('owned order list drops private data and rejects a single foreign order',async()=>{
 const row={display_id:7,customer_id:'owner',status:'pending',fulfillment_status:'not_fulfilled',payment_status:'not_paid',metadata:{private:'secret'}};
 const orders=[row];
 const adapter=medusaCustomerIdentity({baseUrl:'https://medusa.example',publishableKey:'pk_fixture',
  fetchImpl:async(url,options)=>{
   assert.equal(url.pathname,'/store/orders');
   assert.equal(options.redirect,'error');
   assert.equal(options.cache,'no-store');
   assert.equal(options.headers.Authorization,'Bearer fixture');
   return Response.json({orders});
  }});
 const credentials={customerId:'owner',accessToken:'fixture'};
 assert.deepEqual(await adapter.orders(credentials),[{number:7,status:'pending',payment:'not_paid',fulfillment:'not_fulfilled'}]);
 orders.push({...row,customer_id:'other'});
 await assert.rejects(adapter.orders(credentials),/unavailable/);
});
