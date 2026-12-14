import {providerDatabaseStatus} from './provider-db-status.mjs';
import {catalog} from './commerce.mjs';
const knownSkus=new Set(catalog.map(v=>v.sku));
function baseURL(value){
 const url=new URL(value);
 if(url.protocol!=='http:'||!/^([a-z0-9-]+\.)+railway\.internal$/.test(url.hostname)||!url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Invalid private provider URL');
 return url;
}
async function readJSON(url,headers,fetchImpl){
 const r=await fetchImpl(url,{method:'GET',headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3500)});
 if(!r.ok)throw Error('Provider unavailable');
 const reader=r.body?.getReader();if(!reader)throw Error('Invalid provider response');
 let size=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>262144){await reader.cancel();throw Error('Provider response too large');}parts.push(value);}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
async function medusa(env,fetchImpl){
 if(!env.MEDUSA_INTERNAL_URL&&!env.MEDUSA_PUBLISHABLE_KEY)return {name:'Medusa',status:'not_connected'};
 try{
  if(!env.MEDUSA_PUBLISHABLE_KEY)throw Error('Missing key');
  const url=new URL('/store/products',baseURL(env.MEDUSA_INTERNAL_URL));url.searchParams.set('limit','100');url.searchParams.set('fields','id,handle,*variants');
  const d=await readJSON(url,{'x-publishable-api-key':env.MEDUSA_PUBLISHABLE_KEY},fetchImpl);
  if(!Array.isArray(d.products)||!Number.isInteger(d.count)||d.count<d.products.length||d.products.some(p=>!Array.isArray(p.variants)))throw Error('Invalid product response');
  const skus=new Set(d.products.flatMap(p=>p.variants.map(v=>v.sku)).filter(s=>knownSkus.has(s)));
  return {name:'Medusa',status:'connected_read_only',matched_variants:skus.size,expected_variants:knownSkus.size,complete_scan:d.count===d.products.length};
 }catch{return {name:'Medusa',status:'unavailable'};}
}
async function payload(env,fetchImpl){
 if(!env.PAYLOAD_INTERNAL_URL&&!env.PAYLOAD_READER_KEY)return {name:'Payload CMS',status:'not_connected'};
 try{
  if(!env.PAYLOAD_READER_KEY)throw Error('Missing key');
  const url=new URL('/api/seo-pages',baseURL(env.PAYLOAD_INTERNAL_URL));url.searchParams.set('limit','100');url.searchParams.set('depth','0');
  const d=await readJSON(url,{Authorization:'readers API-Key '+env.PAYLOAD_READER_KEY},fetchImpl);
  if(!Array.isArray(d.docs)||!Number.isInteger(d.totalDocs)||d.totalDocs<d.docs.length)throw Error('Invalid CMS response');
  return {name:'Payload CMS',status:'connected_read_only',editorial_records:d.totalDocs};
 }catch{return {name:'Payload CMS',status:'unavailable'};}
}
async function withContaboHealth(provider,index,env,fetchImpl){
 if(provider.status!=='database_only'||env.ADMIN_MODE!=='contabo-private')return provider;
 const url=index===0?'http://medusa:9000/health':'http://payload:3000/api/healthz';
 try{
  const res=await fetchImpl(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(3500)});
  if(!res.ok)return provider;
  await res.body?.cancel();
  return {...provider,status:'runtime_healthy',runtime_verified:true};
 }catch{return provider;}
}
export async function providerStatus({env=process.env,fetchImpl=fetch,read}={}){
 const out=await Promise.all([medusa(env,fetchImpl),payload(env,fetchImpl)]);
 return Promise.all(out.map(async (v,i)=>v.status==='not_connected'?withContaboHealth(await providerDatabaseStatus(i===0?'medusa':'payload',{env,read})??v,i,env,fetchImpl):v));
}
