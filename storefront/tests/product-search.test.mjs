import test from 'node:test';import assert from 'node:assert/strict';import {filterProducts} from '../lib/product-search.mjs';
test('storefront filters canonical product finishes and preserves reference prices',()=>{
 assert.equal(filterProducts().length,6);assert.equal(filterProducts({q:'deep rose'})[0].id,'deep-rose');assert.equal(filterProducts({q:'not-a-finish'}).length,0);
 assert.equal(filterProducts({size:'13'}).length,6);assert.throws(()=>filterProducts({size:'14'}));assert.equal(filterProducts({sort:'price-asc'})[0].price,399);assert.equal(filterProducts({sort:'price-desc'})[0].price,499);
});
