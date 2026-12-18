import test from 'node:test';import assert from 'node:assert/strict';
import {products,quote} from '../lib/catalog.mjs';
import {previewPrices,validateProjection,getPrivateCatalog,applyPrivatePrices} from '../lib/private-catalog.mjs';
const fixture=()=>({schema_version:1,mode:'private-draft',currency:'USD',checkout_available:false,inventory_verified:false,variants:products.flatMap(p=>p.sizes.map(size=>({id:p.id,size,sku:'OR5-'+p.id.toUpperCase()+'-'+size,reference_price_cents:p.price*100,draft_price_cents:p.id==='gold'&&size===6?45000:null,revision:0})))});
test('database-backed quote preserves reference and marks entered price',()=>{const q=quote([{id:'gold',size:6,qty:2,price:1}]);const r=applyPrivatePrices(q,validateProjection(fixture()));assert.equal(r.draft_subtotal_cents,90000);assert.equal(r.reference_subtotal_cents,99800);assert.equal(r.checkout_available,false);assert.equal(r.lines[0].price_basis,'entered-draft');assert.equal(applyPrivatePrices(q,null).price_source,'bundled-reference');});
test('reject incomplete, duplicate, tampered projections',()=>{for(const mutate of [d=>d.variants.pop(),d=>d.variants[0]=d.variants[1],d=>d.variants[0].reference_price_cents=1,d=>d.checkout_available=true]){const d=fixture();mutate(d);assert.throws(()=>validateProjection(d));}});
test('private endpoint cannot silently fall back when configured',async()=>{assert.equal(await getPrivateCatalog({env:{}}),null);let called=false;await assert.rejects(getPrivateCatalog({env:{DRAFT_CATALOG_URL:'http://public.example:8080/api/internal/catalog'},fetchImpl:async()=>{called=true;}}));assert.equal(called,false);const env={DRAFT_CATALOG_URL:'http://draft-admin.railway.internal:8080/api/internal/catalog'};await assert.rejects(getPrivateCatalog({env,fetchImpl:async()=>new Response('',{status:503})}));const projection=await getPrivateCatalog({env,fetchImpl:async(url,opts)=>{assert.equal(opts.redirect,'error');return Response.json(fixture());}});assert.equal(projection.size,48);});

test('product preview scopes draft prices to the finish and falls back on unavailable data',async()=>{
 const env={DRAFT_CATALOG_URL:'http://draft-admin.railway.internal:8080/api/internal/catalog'};
 const gold=products.find(p=>p.id==='gold');
 const options={env,fetchImpl:async()=>Response.json(fixture())};
 assert.deepEqual(await previewPrices(gold,options),{6:45000});
 assert.deepEqual(await previewPrices(products.find(p=>p.id==='black'),options),{});
 assert.deepEqual(await previewPrices(gold,{env,fetchImpl:async()=>Response.json({})}),{});
 assert.deepEqual(await previewPrices(gold,{...options,env:{...env,RAILWAY_PUBLIC_DOMAIN:'example.org'}}),{});
});
