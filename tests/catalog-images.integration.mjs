// Run after building Payload and migrating an isolated local wearable_payload database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {once} from 'node:events';
import {assetRequest} from '../src/product-assets.mjs';
const sharp=createRequire(new URL('../providers/payload/package.json',import.meta.url))('sharp');

test('catalog credentials retrieve only approved image derivatives for the matching product',{timeout:90000},async()=>{
 const db=new URL(process.env.DATABASE_URL);
 assert.ok(db.hostname==='127.0.0.1'&&db.pathname==='/wearable_payload'&&!db.search&&db.username==='ci');
 assert.ok(process.env.CI==='true'&&process.env.STACK_CI_TEST==='true'&&!process.env.RAILWAY_ENVIRONMENT_ID);
 const base='http://127.0.0.1:3098';
 const key=()=>randomBytes(32).toString('hex');
 const reader=key(),writer=key(),product='prod_'+randomBytes(12).toString('hex');
 const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3098'],
  {cwd:'providers/payload',env:{NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1',DATABASE_URL:db.href,
   PAYLOAD_SECRET:key(),PRODUCT_ASSET_TOKEN:writer,PRODUCT_DERIVATIVE_TOKEN:reader},stdio:'ignore'});
 try{
  for(let i=0;i<60;i++){
   assert.equal(child.exitCode,null);
   if(await fetch(base+'/api/healthz').then(r=>r.ok).catch(()=>false))break;
   await delay(500);
  }
  const local={STACK_CI_TEST:'true',PAYLOAD_INTERNAL_URL:base};
  const author={id:'author'},reviewer={id:'reviewer'};
  const staff={...local,PRODUCT_ASSET_TOKEN:writer},readOnly={...local,PRODUCT_DERIVATIVE_TOKEN:reader};
  const bytes=await sharp({create:{width:420,height:420,channels:3,background:'#259041'}}).png().toBuffer();
  const {asset}=await assetRequest(product,author,{action:'upload',filename:'test.png',
    rights:'Synthetic test swatch',bytes:bytes.toString('base64')},staff);
  const image={action:'derivative',asset};
  await assert.rejects(assetRequest(product,author,image,readOnly),/rejected/);
  for(const action of ['approve','upload','list','activate','check','thumbnail','editorial']){
    const response=await fetch(base+'/api/product-assets',{method:'POST',headers:{
      'Content-Type':'application/json',Authorization:'Bearer '+reader},
      body:JSON.stringify({product,actor:reviewer.id,action,asset})});
    assert.equal(response.status,403);
  }
  await assetRequest(product,reviewer,{action:'approve',asset},staff);
  await assert.rejects(assetRequest(product+'x',author,image,readOnly),/rejected/);
  const result=await assetRequest(product,author,image,readOnly);
  assert.deepEqual(Object.keys(result),['files']);
  assert.ok(result.files['400.webp']);
 }finally{
  if(child.exitCode===null&&child.signalCode===null){
   const exit=once(child,'exit');child.kill();await exit;
  }
 }
});
