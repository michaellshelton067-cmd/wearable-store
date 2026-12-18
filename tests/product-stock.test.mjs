import test from 'node:test';
import assert from 'node:assert/strict';
import {stockProjection} from '../src/product-stock.mjs';

test('stock requires matched identities, complete nonnegative levels and a single managed item',()=>{
  const row={id:'tea',fields:{variants:[{id:'v'}]}};
  const variant={id:'v',manage_inventory:true,inventory_items:[{inventory_item_id:'i',required_quantity:1}]};
  const level={inventory_item_id:'i',location_id:'a',stocked_quantity:2,reserved_quantity:2};
  const inspect=(levels,v=variant)=>stockProjection(row,{id:'tea',variants:[v],levels})[0].available;
  assert.equal(inspect([]),null);
  assert.equal(inspect([level]),0);
  assert.equal(inspect([level,{...level,location_id:'b',stocked_quantity:5}]),3);
  assert.equal(inspect([{...level,reserved_quantity:3}]),null);
  assert.equal(inspect([level],{...variant,manage_inventory:false}),null);
  assert.throws(()=>inspect([level,level]));
  assert.throws(()=>inspect([{...level,reserved_quantity:-1}]));
  assert.throws(()=>inspect([level],{...variant,id:'wrong'}));
});

import {releasedVariants} from '../src/product-pricing.mjs';
test('an additional draft identity cannot leak into the approved snapshot or mask missing IDs',()=>{
  const row={id:'p',fields:{variants:[{id:'approved'}]}};
  const data={id:'p',variants:[{id:'approved'},{id:'unreleased'}],levels:[]};
  assert.throws(()=>stockProjection(row,data));
  assert.deepEqual(stockProjection(row,releasedVariants(row,data)).map(v=>v.id),['approved']);
  assert.throws(()=>stockProjection(row,releasedVariants(row,{...data,variants:[data.variants[1]]})));
});
