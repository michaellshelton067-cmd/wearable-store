import test from 'node:test';
import assert from 'node:assert/strict';
import {checklist,shards} from '../src/product-readiness.mjs';

test('native mismatch, missing stock, rights and route evidence independently block approval',()=>{
  const row={id:'prod_A',fields:{name:'Tea',category:'Tea',slug:'tea',summary:'Green tea',
    variants:[{id:'variant_A',sku:'T',options:{Size:'100g'}}],gallery:[{asset:'a'.repeat(64),alt:'Tea',role:'primary'}]},
    overlap:{},discovery:{issues:[],pages:[{locale:'en',canonical:'https://shop.internal/en/products/tea',
      path:'/en/products/tea',intended:{index:true}}]},
    pricing:{prices:[{id:'variant_A',currency:'USD',amount:250}]},
    inventory:{items:[{id:'variant_A',sku:'T',available:0}]}};
  const report=checklist(row,'en',true);
  assert.equal(report.ready,true);
  assert.equal(report.feed[0].available,0);
  assert.equal(checklist(row,'en',false).ready,false);
  for(const patch of [{categoryState:{archived:true}},{pricing:null},{pricing:{...row.pricing,discrepancies:[{id:'variant_A'}]}},
    {inventory:null},{discovery:{issues:[],pages:[]}}])
    assert.equal(checklist({...row,...patch},'en',true).ready,false);
  assert.deepEqual(shards(Array(50001).fill('x')).map(a=>a.length),[50000,1]);
});
