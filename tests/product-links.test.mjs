import test from 'node:test';
import assert from 'node:assert/strict';
import {linkGraph,facetPage} from '../src/product-links.mjs';
test('private discovery graph tracks broken relationships, cycles and orphan depth',()=>{
  const check=linkGraph([{id:'a',path:'/a',fields:{category:'Tea',related:'b'}},
    {id:'b',path:'/b',fields:{related:'a,c'}},{id:'d',path:'/d',fields:{}},
    {id:'e',path:'/e',fields:{category:'Tea',name:'Tea sizes',resources:['Comparison']}}]);
  assert.equal(check('a').cycle,true);
  assert.equal(check('a').suggested[0].id,'e');
  assert.equal(check('a').resources[0].name,'Comparison / Tea sizes');
  assert.equal(check('b').depth,3);
  assert.deepEqual(check('b').broken,['c']);
  assert.equal(check('d').orphan,true);
});
test('1000 facet links accept only curated, bounded and stocked pages',()=>{
  const start=performance.now();
  const entries=[{category:'tea',collection:null,available:1,pages:3,description:'Tea selections'}];
  for(let i=0;i<1000;i++){
    const url='/collection?category=tea&page='+i;
    assert.equal(!!facetPage(url,entries),i>=1&&i<=3);
    assert.equal(facetPage(url+'&category=tea',entries),null);
  }
  assert.equal(facetPage('/collection?category=tea',[{...entries[0],available:0}]),null);
  console.log('Facet checks ms',Math.round(performance.now()-start));
});
