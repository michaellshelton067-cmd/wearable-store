import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteContext,verifiedCheckoutQuote} from '../src/checkout-quote-policy.mjs';
const lines=[{sku:'fixture',quantity:2,unitPriceCents:1000}],destination={country:'US',state:'PA',postalCode:'19001'};
const context=quoteContext({lines,destination});
const shipping={context,currency:'usd',providerReference:'shipping-fixture',expiresAt:2000,amountCents:500};
const tax={...shipping,providerReference:'tax-fixture',amountCents:100};
const fixture={lines,destination,shipping,tax,now:1000};
test('shipping and tax are tied to the same street and city',()=>{
 const address={...destination,street1:'One',city:'Fixture'};
 assert.notEqual(quoteContext({lines,destination:address}),quoteContext({lines,destination:{...address,street1:'Two'}}));
});
test('matching provider quotes calculate totals',()=>assert.equal(verifiedCheckoutQuote(fixture).totalCents,2600));
test('expired or missing quotes fail closed',()=>{assert.throws(()=>verifiedCheckoutQuote({...fixture,now:2000}));assert.throws(()=>verifiedCheckoutQuote({...fixture,tax:null}));});
test('address and cart changes invalidate quotes',()=>{assert.throws(()=>verifiedCheckoutQuote({...fixture,destination:{...destination,postalCode:'19002'}}));assert.throws(()=>verifiedCheckoutQuote({...fixture,lines:[{...lines[0],quantity:3}]}));});
test('duplicate SKU and unsupported destination rejected',()=>{assert.throws(()=>quoteContext({lines:[...lines,...lines],destination}));assert.throws(()=>quoteContext({lines,destination:{...destination,country:'CA'}}));});
