import test from 'node:test';import assert from 'node:assert/strict';import {products,variantCount,quote} from '../lib/catalog.mjs';
test('48 draft variants across six finishes',()=>{assert.equal(products.length,6);assert.equal(variantCount,48);});
test('server ignores client price and does not enable checkout',()=>{const q=quote([{id:'gold',size:6,qty:1,price:1},{id:'gold',size:6,qty:2}]);assert.equal(q.reference_subtotal_cents,149700);assert.equal(q.checkout_available,false);assert.equal(q.inventory_verified,false);});
test('reject invalid variants and quantities',()=>{for(const x of [{id:'gold',size:3,qty:1},{id:'unknown',size:6,qty:1},{id:'gold',size:6,qty:10}])assert.throws(()=>quote([x]));assert.throws(()=>quote([{id:'gold',size:6,qty:5},{id:'gold',size:6,qty:5}]));});
