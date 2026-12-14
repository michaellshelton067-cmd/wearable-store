import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSeoDrafts} from '../src/seo-draft-package.mjs';
import {products,productPath} from '../src/catalog-intelligence.mjs';
test('SEO draft package covers all canonical products and forbids publication',()=>{
 const p=buildSeoDrafts();
 assert.equal(p.publication_enabled,false);assert.equal(p.external_sync,false);
 assert.deepEqual(p.records.map(r=>r.pageId),products.map(r=>r.id));
 for(const r of p.records){
  assert.equal(r.path,productPath(r.pageId));
  assert.deepEqual(r.robots,{index:false,follow:false});
  assert.match(r.description,/not verified/);
  assert.ok(r.title.length<=120&&r.description.length<=320&&r.keyword.length<=120&&r.reviewNote.length<=1000);
  assert.ok(!Object.hasOwn(r,'offers'));
 }
});
