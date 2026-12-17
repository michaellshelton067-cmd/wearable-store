import {timingSafeEqual} from 'node:crypto';
export function privateProductAccess(authorization,env=process.env){
 const token=env.PRIVATE_PREVIEW_PASSWORD,key=env.PRODUCT_READ_TOKEN;
 const supplied=Buffer.from(authorization||''),expected=Buffer.from('Basic '+Buffer.from('preview:'+token).toString('base64'));
 return Boolean(token&&key&&key!==token&&[key,token].every(s=>/^[a-f0-9]{64}$/.test(s))&&
   !env.RAILWAY_PUBLIC_DOMAIN&&!env.RAILWAY_TCP_PROXY_DOMAIN&&supplied.length===expected.length&&timingSafeEqual(supplied,expected));
}
export async function readProductProjection(path,env=process.env,fetchImpl=fetch){
 const source=new URL(env.PRODUCT_CATALOG_URL??env.PRODUCT_ADMIN_URL),key=env.PRODUCT_READ_TOKEN;
 if(source.pathname!=='/'||source.search||source.hash)throw Error('Invalid catalog origin');
 if(!key||! /^[a-f0-9]{64}$/.test(key)||env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN||
    source.protocol!=='http:'||source.username||source.password||!source.port||
    !(/^([a-z0-9-]+\.)+railway\.internal$/.test(source.hostname)||
      (env.STACK_CI_TEST==='true'&&source.hostname==='127.0.0.1')))throw Error('Private product connection unavailable');
 const target=new URL('/api/internal/product-preview',source);target.searchParams.set('path',path);
 return fetchImpl(target,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+key}});
}
const validPath=path=>typeof path==='string'&&/^\/[a-z]{2}(?:-[a-z]{2})?\/products\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path);
export async function homeCatalog(authorization,{env=process.env,fetchImpl=fetch}={}){
 if(!privateProductAccess(authorization,env))return {state:'protected',products:[]};
 try{
  const r=await readProductProjection('/collection',env,fetchImpl);if(!r.ok)throw Error();
  const data=await r.json();if(!Array.isArray(data.list)||data.list.length>20)throw Error();
  const products=data.list.slice(0,3).map(p=>{
   if(!validPath(p.path)||typeof p.name!=='string'||typeof p.description!=='string'||
      !Number.isSafeInteger(p.minAmount)||p.minAmount<0||!Number.isSafeInteger(p.maxAmount)||p.maxAmount<p.minAmount||
      !Number.isSafeInteger(p.available)||p.available<0||typeof p.image!=='boolean')throw Error();
   return {path:p.path,name:p.name,description:p.description,minAmount:p.minAmount,maxAmount:p.maxAmount,available:p.available,image:p.image};
  });
  return {state:'ready',products};
 }catch{return {state:'unavailable',products:[]};}
}
