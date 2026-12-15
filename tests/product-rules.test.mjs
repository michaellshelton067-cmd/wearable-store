import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect} from '../admin/product-rules.mjs';

test('missing fallback metadata and unsafe values block review from the first draft',()=>{
  assert.equal(inspect({}).issues.filter(i=>i.severity==='blocker').length,2);
  const base={name:'Tea',summary:'Loose leaf',attributes:'Origin|text|Japan\nOrganic|boolean|false'};
  const preview=inspect(base);
  assert.equal(preview.title,'Tea');
  assert.equal(preview.description,'Loose leaf');
  assert.ok(!preview.issues.some(i=>i.severity==='blocker'));
  for(const patch of [{attributes:'Origin|text|Japan\norigin|text|France'},{attributes:'Price|number|NaN'},
    {description:'<script>'},{weight:1.5},{intent:'unknown'},{slug:'../admin'}])
    assert.ok(inspect({...base,...patch}).issues.some(i=>i.severity==='blocker'));
});

test('variant validation catches equivalent GTIN, casing, shape and combinations',()=>{
  const a={options:{Color:'Red'},sku:'A',gtin:'4006381333931'};
  const b={options:{Color:'Blue'},sku:'B'};
  function bad(second){
    return inspect({variants:[a,second]}).issues.find(i=>i.field==='variants');
  }
  assert.equal(bad(b),undefined);
  for(const patch of [{sku:'a'},{gtin:'04006381333931'},{options:{Color:'red'}},{options:{Size:'Large'}},{retired:'no'}])
    assert.ok(bad({...b,...patch}));
});
