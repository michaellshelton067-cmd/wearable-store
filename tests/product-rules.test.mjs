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

import {minorUnits,priceError} from '../admin/price-rules.mjs';
test('price precision, free policy, comparison and cost validation',()=>{
  assert.equal(minorUnits('12.34','USD'),1234);
  assert.equal(minorUnits('12.34','JPY'),null);
  assert.equal(minorUnits('12.345','KWD'),12345);
  assert.equal(minorUnits('12.345','USD'),null);
  const p={id:'variant_ABC',currency:'USD',amount:100};
  assert.equal(priceError([p]),undefined);
  assert.equal(priceError([{...p,amount:0,free:true}]),undefined);
  for(const change of [{amount:0},{amount:1.5},{amount:-1},{compare:99},{cost:-1},{currency:'XXX'}])
    assert.ok(priceError([{...p,...change}]));
});

import {translationError} from '../admin/product-rules.mjs';
test('localized headings must follow the product H1, empty and missing are distinct',()=>{
  const check=content=>translationError({locale:'de',content});
  assert.equal(check({name:'Tee',summary:'',description:'## Material\n### Details'}),undefined);
  for(const content of [{name:'<h1>'},{description:'# Duplicate H1'},{description:'### Skipped'},{related:'bad'},{cost:123}])
    assert.ok(check(content));
});

test('topic relevance and repetition are advisory and never density scores',()=>{
  const {issues}=inspect({name:'Tea',topic:'Coffee',summary:'Green leaves',description:'Green leaves',meta:'m'.repeat(200)});
  for(const field of ['topic','meta','description'])assert.ok(issues.some(i=>i.field===field&&i.severity==='warning'));
  assert.ok(!issues.some(i=>i.severity==='blocker'));
});
