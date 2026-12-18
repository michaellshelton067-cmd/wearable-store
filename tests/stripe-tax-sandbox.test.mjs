import test from 'node:test';
import assert from 'node:assert/strict';
import {stripeTaxSandbox} from '../src/stripe-tax-sandbox.mjs';
const input={lines:[{sku:'fixture',quantity:2,unitPriceCents:1000}],destination:{country:'US',state:'PA',postalCode:'19001'},shippingCents:500,currency:'usd'};
test('tax calculation includes shipping and extended line price',async()=>{const adapter=stripeTaxSandbox({secretKey:'sk_test_fixture',clock:()=>1000,fetchImpl:async(url,options)=>{assert.equal(options.body.get('shipping_cost[amount]'),'500');assert.equal(options.body.get('line_items[0][amount]'),'2000');return {ok:true,json:async()=>({id:'taxcalc_fixture',livemode:false,currency:'usd',tax_amount_exclusive:150})};}});assert.equal((await adapter.quote(input)).amountCents,150);});
test('reject live credentials',()=>assert.throws(()=>stripeTaxSandbox({secretKey:'sk_live_fixture'})));
test('reject provider error',async()=>{const adapter=stripeTaxSandbox({secretKey:'sk_test_fixture',fetchImpl:async()=>({ok:false,status:503})});await assert.rejects(()=>adapter.quote(input));});
