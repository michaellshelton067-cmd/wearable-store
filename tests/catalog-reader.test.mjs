import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {catalogServer,readerConfig,verifyReader} from '../src/catalog-reader.mjs';

const env={PRODUCT_READ_TOKEN:'3'.repeat(64),CATALOG_DATABASE_URL:'postgresql://reader@127.0.0.1/test'};
test('catalog reader rejects shared staff credentials, unsafe origins and broad database access',async()=>{
 assert.equal(readerConfig(env).port,8197);
 for(const patch of [{PRODUCT_READ_TOKEN:''},{CATALOG_PORT:'0'},{RAILWAY_PUBLIC_DOMAIN:'public.invalid'},
  {CATALOG_DATABASE_URL:'postgresql://reader@remote.invalid/test'},{CATALOG_DATABASE_URL:env.CATALOG_DATABASE_URL+'?host=remote.invalid'},
  {MEDUSA_PRODUCT_DRAFT_TOKEN:'draft'},{ADMIN_ACCESS_TOKEN:'admin'},{CUSTOMER_DATABASE_URL:'private'},
  {PRODUCT_ASSET_TOKEN:'write'},{PRODUCT_DERIVATIVE_TOKEN:env.PRODUCT_READ_TOKEN},{DATABASE_URL:'privileged'},{PGPASSWORD:'owner'}])
  assert.throws(()=>readerConfig({...env,...patch}));
 await assert.rejects(verifyReader({query:async()=>({rows:[{restricted:false}]})}));
});

test('independent catalog only serves authenticated reads and never writes diagnostics',async()=>{
 const statements=[];
 const pool={async query(sql,values){
   statements.push(sql);
   if(sql.includes('storefront_releases'))return {rows:[]};
   if(sql.includes('storefront_withdrawals'))return {rowCount:values[0]==='/en/products/old'?1:0};
   throw Error('Unexpected statement');
 }};
 const server=catalogServer(pool,env);
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const path='/api/internal/product-preview?path=/collection';
  const headers={authorization:'Bearer '+env.PRODUCT_READ_TOKEN};
  const call=(target=path,options={})=>fetch(base+target,{headers,...options});
  assert.equal((await call(path,{headers:{}})).status,401);
  assert.equal((await call(path,{method:'POST'})).status,405);
  assert.equal((await call(path,{headers:{...headers,origin:'https://example.invalid'}})).status,403);
  for(const blocked of ['/admin','/api/admin/customers','/api/internal/catalog',path+'&path=/browse'])
    assert.equal((await call(blocked)).status,404);
  assert.equal(statements.length,0);
  const response=await call();
  assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
  assert.deepEqual((await response.json()).list,[]);
  assert.deepEqual(await (await call(path.replace('/collection','/en/products/old'))).json(),{gone:true});
  assert.equal((await call(path.replace('/collection','/en/products/missing'))).status,404);
  assert.ok(statements.every(s=>s.startsWith('SELECT ')&&s.includes('wearable_draft.storefront_')));
 }finally{server.closeAllConnections();server.close();}
});
