import {products} from './catalog.mjs';
const ids=new Set(products.map(p=>p.id));
export function validateEditorial(data){
 if(!data||data.schema_version!==1||data.mode!=='private-draft'||data.indexing_enabled!==false||!Array.isArray(data.pages)||data.pages.length!==ids.size)throw Error('Invalid editorial projection');
 const pages=new Map();
 for(const p of data.pages){
  if(!p||!ids.has(p.id)||pages.has(p.id)||!Number.isSafeInteger(p.revision)||p.revision<0)throw Error('Invalid page');
  if(!((p.title===null&&p.description===null)||(typeof p.title==='string'&&p.title.trim()&&p.title.length<=120&&typeof p.description==='string'&&p.description.trim()&&p.description.length<=320)))throw Error('Invalid editorial text');
  pages.set(p.id,{title:p.title,description:p.description,revision:p.revision});
 }
 return pages;
}
export async function getPrivateEditorial({env=process.env,fetchImpl=fetch}={}){
 if(!env.DRAFT_CATALOG_URL)return null;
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
export async function previewEditorial(id,options){try{return (await getPrivateEditorial(options))?.get(id)??null;}catch{return null;}}
