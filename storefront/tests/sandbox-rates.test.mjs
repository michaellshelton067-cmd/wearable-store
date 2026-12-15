import test from 'node:test';
import assert from 'node:assert/strict';
import {sandboxRates} from '../lib/sandbox-rates.mjs';

const env={CHECKOUT_SANDBOX_ENABLED:'true',SHIPPO_TEST_TOKEN:'shippo_test_fixture',
 STRIPE_TEST_SECRET_KEY:'sk_test_fixture',SHIPPO_TEST_ORIGIN:'{"country":"US"}',
 SHIPPO_TEST_PARCEL:'{"weight":"1","mass_unit":"oz"}'};
const cart={lines:[{id:'gold',size:6,qty:2,price_basis:'entered-draft',draft_unit_cents:12345}]};
const destination={country:'US',state:'PA',postalCode:'19001',street1:'Test street',city:'Test city'};
test('single checkout combines lowest test shipment and tax on trusted lines',async()=>{
 const called=[];
 const result=await sandboxRates(cart,destination,{env,fetchImpl:async(url,options)=>{
  called.push(url);
  assert.equal(options.redirect,'error');
  if(called.length===1){
   const body=JSON.parse(options.body);
   assert.equal(body.parcels.length,2);
   assert.equal(body.address_to.zip,'19001');
   return Response.json({test:true,rates:['9.10','5.02'].map((amount,index)=>({
    amount,currency:'USD',provider:'Test',object_id:'private-'+index,servicelevel:{name:'Ground'}
   }))});
  }
  assert.equal(options.body.get('line_items[0][amount]'),'24690');
  assert.equal(options.body.get('shipping_cost[amount]'),'502');
  assert.equal(options.body.get('customer_details[address][city]'),'Test city');
  return Response.json({id:'taxcalc_fixture',livemode:false,currency:'usd',tax_amount_exclusive:1200});
 }});
 assert.deepEqual(called,['https://api.goshippo.com/shipments/','https://api.stripe.com/v1/tax/calculations']);
 assert.equal(result.total_cents,26392);
 assert.equal(result.shipping_cents,502);
 assert.ok(!JSON.stringify(result).includes('private-'));
});
test('rate configuration and reference price checks run before external calls',async()=>{
 let count=0;
 const fetchImpl=()=>{count++;throw Error('unexpected');};
 for(const change of [{CHECKOUT_SANDBOX_ENABLED:'false'},{RAILWAY_PUBLIC_DOMAIN:'example.test'},
  {SHIPPO_TEST_TOKEN:'shippo_live_fixture'},{STRIPE_TEST_SECRET_KEY:'sk_live_fixture'}])
  await assert.rejects(sandboxRates(cart,destination,{env:{...env,...change},fetchImpl}));
 await assert.rejects(sandboxRates({lines:[{...cart.lines[0],price_basis:'reference'}]},destination,{env,fetchImpl}));
 assert.equal(count,0);
});
