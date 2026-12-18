import test from 'node:test';
import assert from 'node:assert/strict';
import {discovery} from '../src/product-discovery.mjs';

const origin='https://store.internal';
const row={revision:1,routes:[{locale:'en',path:'/en/products/tea'},{locale:'de',path:'/de/products/tee'},
  {locale:'en',path:'/en/products/old',redirect:'/en/products/tea'}],
  fields:{indexing:'index',variantPolicy:'separate',variants:[{id:'v1'},{id:'v2',retired:true}]}};
test('one candidate per locale and variant with reciprocal alternates and forced privacy',()=>{
  const result=discovery(row,origin);
  assert.deepEqual(result.issues,[]);
  assert.equal(new Set(result.pages.map(p=>p.canonical)).size,4);
  for(const page of result.pages){
    assert.ok(page.intended.index);
    assert.equal(page.observed,null);
    assert.match(page.robots,/noindex/);
    for(const path of Object.values(page.alternates))
      assert.equal(result.pages.find(p=>p.path===path).alternates[page.locale],page.path);
  }
});
test('external, unapproved, redirected or parameterized overrides fail closed',()=>{
  const approved=[{path:'/en/products/other',locale:'en',status:'active'}];
  const run=canonical=>discovery({...row,fields:{canonical}},origin,approved);
  for(const value of ['http://store.internal/en/products/other','https://elsewhere.invalid',origin+'/en/products/old',
    origin+'/en/products/other?x=3',origin+'/unknown'])assert.ok(run(value).issues.length);
  assert.equal(run(origin+'/en/products/other').issues.length,0);
});
