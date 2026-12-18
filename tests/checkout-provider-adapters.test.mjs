import test from 'node:test';
import assert from 'node:assert/strict';
import {requestCheckoutQuotes} from '../src/checkout-provider-adapters.mjs';
const response={currency:'usd',amountCents:500,reference:'fixture',expiresAt:999999};
const fixture={lines:[{sku:'fixture',quantity:2,unitPriceCents:1000}],destination:{country:'US',state:'PA',postalCode:'19001'},now:1000,shippingProvider:{quote:async()=>response},taxProvider:{quote:async input=>{assert.equal(input.shippingCents,500);return {...response,amountCents:100};}}};
test('shipping precedes tax and expiry is bounded',async()=>{const result=await requestCheckoutQuotes(fixture);assert.equal(result.totals.totalCents,2600);assert.equal(result.expiresAt,301000);});
test('provider failure does not fabricate free shipping',async()=>{await assert.rejects(()=>requestCheckoutQuotes({...fixture,shippingProvider:{quote:async()=>{throw Error('unavailable');}}}));});
test('invalid tax response rejected',async()=>{await assert.rejects(()=>requestCheckoutQuotes({...fixture,taxProvider:{quote:async()=>({...response,amountCents:-1})}}));});
