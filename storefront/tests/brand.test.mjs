import test from 'node:test';
import assert from 'node:assert/strict';
import {brandProfile,readBrand} from '../lib/brand.mjs';
test('brand profile is explicitly selectable',()=>assert.equal(brandProfile('ouraDemo').name,'Oura — concept preview'));
test('unknown and inherited names fall back',()=>{for(const key of ['unknown','constructor','__proto__'])assert.equal(brandProfile(key).name,'Ring Edit');});

const env={PAYLOAD_INTERNAL_URL:'http://payload.railway.internal:3001',PAYLOAD_READER_KEY:'fixture',STOREFRONT_BRAND_PROFILE:'ouraDemo'};
const data={displayName:'New name',headline:'New headline',description:'New description',accent:'#aAbBcC',background:'#112233'};
test('brand read scopes credentials and selects fixed fields',async()=>{
 const result=await readBrand(env,async(url,options)=>{
  assert.equal(url,env.PAYLOAD_INTERNAL_URL+'/api/globals/brand-settings');
  assert.equal(options.headers.Authorization,'readers API-Key fixture');
  assert.equal(options.redirect,'error');
  return Response.json({...data,private:'secret'});
 });
 assert.deepEqual(result,{name:data.displayName,headline:data.headline,description:data.description,accent:data.accent,background:data.background,eyebrow:brandProfile('ouraDemo').eyebrow});
});
test('brand read preserves selected profile on invalid settings and failures',async()=>{
 for(const request of [()=>Response.json({...data,accent:'#fff;display:none'}),()=>Response.json({...data,headline:' '}),()=>new Response('',{status:403}),()=>{throw Error('offline')}])
  assert.equal(await readBrand(env,request),brandProfile('ouraDemo'));
 let calls=0;
 for(const config of [{...env,PAYLOAD_READER_KEY:''},{...env,PAYLOAD_INTERNAL_URL:env.PAYLOAD_INTERNAL_URL+'@example.org'}])
  assert.equal(await readBrand(config,()=>calls++),brandProfile('ouraDemo'));
 assert.equal(calls,0);
});
