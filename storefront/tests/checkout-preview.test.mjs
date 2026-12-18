import test from 'node:test';
import assert from 'node:assert/strict';
import {POST} from '../app/api/checkout/preview/route.js';
import {products} from '../lib/catalog.mjs';
const fixture={items:[{id:products[0].id,size:products[0].sizes[0],qty:1}],destination:{country:'US',state:'PA',postalCode:'19001'}};
const send=data=>POST(new Request('http://localhost/api/checkout/preview',{method:'POST',body:JSON.stringify(data)}));
test('draft checkout remains noncommercial',async()=>{const response=await send(fixture);assert.equal(response.status,200);const result=await response.json();assert.equal(result.payment_available,false);assert.equal(result.checkout_available,false);assert.equal(result.pricing_verified,false);assert.deepEqual(result.shipping_options,[]);});
test('invalid destination and cart rejected',async()=>{assert.equal((await send({...fixture,destination:{}})).status,400);assert.equal((await send({...fixture,items:[]})).status,400);});
test('bounded checkout body and disabled sandbox reject requests without issuing a quote',async()=>{
 assert.equal((await send({...fixture,extra:'x'.repeat(16384)})).status,413);
 assert.equal((await send({...fixture,requestSandboxRates:true})).status,503);
});
