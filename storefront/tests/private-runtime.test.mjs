import test from 'node:test';import assert from 'node:assert/strict';
import {products} from '../lib/catalog.mjs';
import {privateRuntime,checkPrivateCatalog} from '../lib/private-runtime.mjs';
const env={PORT:'8080',RAILWAY_PRIVATE_DOMAIN:'private-storefront.railway.internal',DRAFT_CATALOG_URL:'http://draft-admin.railway.internal:8080/api/internal/catalog'};
const fixture=()=>({schema_version:1,mode:'private-draft',currency:'USD',checkout_available:false,inventory_verified:false,variants:products.flatMap(p=>p.sizes.map(size=>({id:p.id,size,sku:'OR5-'+p.id.toUpperCase()+'-'+size,reference_price_cents:p.price*100,draft_price_cents:null,revision:0})))});
test('private service requires private network and backend',()=>{assert.deepEqual(privateRuntime(env),{port:8080,host:'::'});for(const patch of [{RAILWAY_PUBLIC_DOMAIN:'example.com'},{RAILWAY_TCP_PROXY_DOMAIN:'proxy.example'},{DRAFT_CATALOG_URL:''},{DRAFT_CATALOG_URL:'https://public.example/api/internal/catalog'},{PORT:'0'}])assert.throws(()=>privateRuntime({...env,...patch}));});
test('readiness requires validated upstream catalog, not just a listening server',async()=>{assert.deepEqual(await checkPrivateCatalog({env,fetchImpl:async()=>Response.json(fixture())}),{status:'ready',catalog:'postgresql-draft',variants:48,checkout_available:false});await assert.rejects(checkPrivateCatalog({env,fetchImpl:async()=>new Response('',{status:503})}));const f=fixture();f.variants.pop();await assert.rejects(checkPrivateCatalog({env,fetchImpl:async()=>Response.json(f)}));});

test('separate catalog mode keeps draft and staff endpoints out of storefront reads',async()=>{
 const {getPrivateCatalog}=await import('../lib/private-catalog.mjs');
 const {getPrivateEditorial}=await import('../lib/private-editorial.mjs');
 const {readProductProjection}=await import('../lib/private-product-client.mjs');
 const split={...env,PRODUCT_CATALOG_URL:'http://catalog.railway.internal:8197',PRODUCT_ADMIN_URL:'http://staff.railway.internal:8080',PRODUCT_READ_TOKEN:'1'.repeat(64)};
 const calls=[];
 const fetchImpl=async(url,options)=>{
  calls.push(url.origin);
  assert.equal(options.headers.Authorization,'Bearer '+split.PRODUCT_READ_TOKEN);
  assert.equal(options.redirect,'error');
  return Response.json({list:[],count:1,page:1});
 };
 assert.equal(await getPrivateCatalog({env:split,fetchImpl}),null);
 assert.equal(await getPrivateEditorial({env:split,fetchImpl}),null);
 assert.equal(calls.length,0);
 assert.equal((await checkPrivateCatalog({env:split,fetchImpl})).catalog,'released-products');
 await readProductProjection('/browse',split,fetchImpl);
 assert.deepEqual(calls,[split.PRODUCT_CATALOG_URL,split.PRODUCT_CATALOG_URL]);
 await assert.rejects(readProductProjection('/collection',{...split,PRODUCT_CATALOG_URL:''},fetchImpl));
 await assert.rejects(checkPrivateCatalog({env:split,fetchImpl:async()=>new Response('',{status:503})}));
 assert.equal(calls.length,2);
});
