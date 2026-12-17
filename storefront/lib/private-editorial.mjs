import {products} from './catalog.mjs';
const ids=new Set(products.map(p=>p.id));
export function validateEditorial(data){
 if(!data||data.schema_version!==1||data.mode!=='private-draft'||data.indexing_enabled!==false||!Array.isArray(data.pages)||data.pages.length!==ids.size)throw Error('Invalid editorial projection');
 const pages=new Map();
 for(const p of data.pages){
  if(!p||!ids.has(p.id)||pages.has(p.id)||!Number.isSafeInteger(p.revision)||p.revision<0)throw Error('Invalid page');
  if(!((p.title===null&&p.description===null)||(typeof p.title==='string'&&p.title.trim()&&p.title.length<=120&&typeof p.description==='string'&&p.description.trim()&&p.description.length<=320)))throw Error('Invalid editorial text');
  const image=p.artwork;
  if(image!=null&&(!['angled','overhead','detail'].includes(image.view)||
    typeof image.alt!=='string'||!image.alt.trim()||image.alt.length>160||
    typeof image.caption!=='string'||image.caption.length>240||
    !Number.isSafeInteger(image.revision)||image.revision<1))throw Error('Invalid product media');
  const artwork=image?{view:image.view,alt:image.alt,caption:image.caption,revision:image.revision}:null;
  const source=p.title===null?null:p.source==='payload'?'payload':'draft';
  pages.set(p.id,{artwork,source,title:p.title,description:p.description,revision:p.revision});
 }
 return pages;
}
export async function getPrivateEditorial({env=process.env,fetchImpl=fetch}={}){
 if(env.PRODUCT_CATALOG_URL!==undefined||!env.DRAFT_CATALOG_URL)return null;
 if(env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN)throw Error('Private preview only');
 const u=new URL(env.DRAFT_CATALOG_URL);
 if(u.protocol!=='http:'||!/^([a-z0-9-]+\.)+railway\.internal$/.test(u.hostname)||!u.port||u.username||u.password||u.pathname!=='/api/internal/catalog'||u.search||u.hash)throw Error('Invalid private editorial endpoint');
 u.pathname='/api/internal/editorial';
 const r=await fetchImpl(u,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3000)});
 if(!r.ok)throw Error('Editorial unavailable');
 const reader=r.body?.getReader();if(!reader)throw Error('Editorial unavailable');
 const parts=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();throw Error('Editorial projection too large');}parts.push(value);}
 return validateEditorial(JSON.parse(Buffer.concat(parts).toString('utf8')));
}
// One process-local snapshot for nontransactional editorial text only.
// No stale-on-error fallback; no caching of stock, quotes or prices.
export function createEditorialCache({load=getPrivateEditorial,now=Date.now,ttlMs=15000}={}){
 let snapshot=null,expires=0,pending=null;
 return async function read(){
  if(snapshot&&now()<expires)return snapshot;
  if(pending)return pending;
  pending=Promise.resolve().then(load).then(value=>{snapshot=value;expires=value?now()+ttlMs:0;return value;}).catch(error=>{snapshot=null;expires=0;throw error;}).finally(()=>{pending=null;});
  return pending;
 };
}
const readEditorial=createEditorialCache();
export async function previewEditorial(id,options){
 try{
  // Explicit options are isolated for test and alternate configurations.
  if(!ids.has(id))return null;
  if(options===undefined&&(process.env.RAILWAY_PUBLIC_DOMAIN||process.env.RAILWAY_TCP_PROXY_DOMAIN||!process.env.DRAFT_CATALOG_URL))return null;
  return (await (options===undefined?readEditorial():getPrivateEditorial(options)))?.get(id)??null;
 }catch{return null;}
}

