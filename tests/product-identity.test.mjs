import test from 'node:test';
import assert from 'node:assert/strict';
import {compareIdentities,requireIdentities} from '../src/product-identity.mjs';

const page = {key:'tea',locale:'de'};
const item = {...page,sku:'T-1',option:'100g',finish:'green'};
const source = {
  expected:[item],drafts:[item],storefront:[item],pages:[page],
  commerce:[{...item,productId:'p',variantId:'v'}],
  cms:[{...page,documentId:1,productId:'p'}]
};
test('identity is independent of fixture size, language and option type',()=>{
  assert.equal(requireIdentities(compareIdentities(source))[0].variantId,'v');
});
test('missing, duplicated, cross-linked, locale and unexpected rows fail closed',()=>{
  for (const key of Object.keys(source)) {
    const rows = source[key];
    for (const replacement of [[],rows.concat(rows)])
      assert.throws(()=>requireIdentities(compareIdentities({...source,[key]:replacement})));
  }
  for (const [key,patch] of [['cms',{locale:'fr'}],['cms',{productId:'other'}],
    ['commerce',{key:'other'}],['drafts',{option:'200g'}],['commerce',{variantId:null}]]) {
    assert.throws(()=>requireIdentities(compareIdentities({...source,[key]:[{...source[key][0],...patch}]})));
  }
  assert.throws(()=>requireIdentities(compareIdentities({...source,drafts:[item,{sku:'other'}]})));
});
