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
