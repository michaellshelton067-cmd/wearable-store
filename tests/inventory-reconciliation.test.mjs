import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../src/commerce.mjs';
import {reconcileInventory} from '../src/provider-status.mjs';

const env={MEDUSA_INTERNAL_URL:'http://medusa.railway.internal:9000',MEDUSA_INTERNAL_READ_TOKEN:'a'.repeat(40)};
const drafts=catalog.map(({sku})=>({sku,stock_quantity:5}));
const fixture=()=>catalog.map(({sku})=>({sku,locations:2,stocked:5,reserved:3}));
function options(items){
 return {env,fetchImpl:async(url,init)=>{
  assert.equal(url.pathname,'/internal/inventory');
  assert.equal(init.method,'GET');
  assert.equal(init.redirect,'error');
  assert.equal(init.headers.Authorization,'Bearer '+env.MEDUSA_INTERNAL_READ_TOKEN);
  return Response.json({status:'ready',items});
 }};
}

test('stock counts compare on hand while availability deducts reservations',async()=>{
 const items=fixture();
 const good=await reconcileInventory(drafts,options(items));
 assert.equal(good.reconciled,true);
 assert.equal(good.matched,48);
 assert.equal(good.rows[0].available,2);
 items[0].reserved=6;
 items[1].stocked=4;
 Object.assign(items[2],{locations:0,stocked:0,reserved:0});
 items.splice(3,1);
 const rows=structuredClone(drafts);
 rows[4].stock_quantity=null;
 const result=await reconcileInventory(rows,options(items.reverse()));
 assert.equal(result.reconciled,false);
 assert.equal(result.matched,43);
 assert.deepEqual(result.rows.slice(0,5).map(r=>r.status),['over_reserved','mismatch','no_levels','missing_item','unverified']);
 assert.equal(result.rows[0].available,-1);
 assert.equal(result.rows[2].available,undefined);
});

test('reject malformed stock snapshots and refuse credential forwarding',async()=>{
 for(const change of [{sku:'unknown'},{sku:drafts[1].sku},{stocked:-1},{reserved:1.5},{locations:0}]){
  const items=fixture();
  Object.assign(items[0],change);
  await assert.rejects(reconcileInventory(drafts,options(items)),/Invalid inventory/);
 }
 let sent=false;
 await assert.rejects(reconcileInventory(drafts,{env:{...env,MEDUSA_INTERNAL_URL:'https://example.org'},fetchImpl:()=>{sent=true;}}));
 assert.equal(sent,false);
});
