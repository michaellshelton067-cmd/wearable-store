import test from 'node:test';
import assert from 'node:assert/strict';
import {browseProducts,browseQuery,collectionItem} from '../src/product-browse.mjs';
const row=(id,name,category,amount,available)=>({snapshot:{id,fields:{category,gallery:[{role:'primary'}]},pages:[{locale:'en',name,path:'/en/products/'+id,metadata:{description:'Approved '+name}},{locale:'en',path:'/en/products/'+id+'/variant/one'}]},amount,available});
const fixtures=[row('ring','Ring','Wearables',39900,2),row('tea','Tea','Food',800,0),row('band','Band','Wearables',2000,7)];
const read=async s=>{const r=fixtures.find(x=>x.snapshot.id===s.id);return {one:{amount:r.amount,available:r.available},two:{amount:r.amount+100,available:0}};};
test('private browse query is bounded and rejects unknown or duplicated input',()=>{
 for(const value of ['/collection?q=ring','/browse?q=a&q=b','/browse?sort=unknown','/browse?page=0','/browse?stock=true','/browse?redirect=https://other.invalid','/browse?q='+('x'.repeat(101))])assert.equal(browseQuery(value),null);
 assert.deepEqual(browseQuery('/browse?q=ring&stock=available&sort=price-asc&page=2'),{q:'ring',category:'',sort:'price-asc',stock:'available',page:2});
});
test('browse supports current native prices, stock, bounded search and category',async()=>{
 let result=await browseProducts(fixtures,'/browse?sort=price-asc',read);
 assert.deepEqual(result.list.map(x=>x.name),['Tea','Band','Ring']);assert.deepEqual(result.categories,['Food','Wearables']);
 assert.deepEqual([result.list[0].minAmount,result.list[0].maxAmount,result.list[0].available],[800,900,0]);
 result=await browseProducts(fixtures,'/browse?category=Wearables&stock=available&sort=price-desc',read);
 assert.deepEqual(result.list.map(x=>x.name),['Ring','Band']);
 result=await browseProducts(fixtures,'/browse?q=tea&stock=available',read);assert.equal(result.total,0);
 result=await browseProducts(fixtures,'/browse?q=RING',read);assert.equal(result.list[0].path,'/en/products/ring');
});
test('browse keeps stable pagination, refuses unreachable pages and propagates unavailable native reads',async()=>{
 const rows=Array.from({length:25},(_,i)=>row('item-'+String(i).padStart(2,'0'),'Same','Wearables',500,1));
 const load=async()=>({v:{amount:500,available:1}});
 const one=await browseProducts(rows,'/browse?page=1',load),two=await browseProducts(rows,'/browse?page=2',load);
 assert.equal(one.list.length,20);assert.equal(two.list.length,5);assert.equal(new Set([...one.list,...two.list].map(i=>i.path)).size,25);
 assert.equal(await browseProducts(rows,'/browse?page=3',load),null);
 await assert.rejects(browseProducts(fixtures,'/browse',async()=>{throw Error('offline');}),/offline/);
 assert.throws(()=>collectionItem(fixtures[0].snapshot,fixtures[0].snapshot.pages[0],{}),/Unverified/);
});
