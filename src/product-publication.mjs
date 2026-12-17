import {timingSafeEqual} from 'node:crypto';
import {assetRequest} from './product-assets.mjs';
import {priceContext,nativeContext,releasedVariants} from './product-pricing.mjs';
import {stockProjection} from './product-stock.mjs';
import {facetPage} from './product-links.mjs';
import {browseProducts,collectionItem} from './product-browse.mjs';
import {parseGalleryPath,releasedGallery} from './product-gallery.mjs';

export function privateProductRequest(headers,env=process.env){
  const token=env.PRODUCT_READ_TOKEN;
  if(!token||! /^(?:[a-f0-9]{64})$/.test(token)||token===env.ADMIN_ACCESS_TOKEN)return false;
  const supplied=Buffer.from(headers.authorization||''),expected=Buffer.from('Bearer '+token);
  return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
}

export async function releasedCommerce(snapshot){
  const [pricing,data]=await Promise.all([priceContext(snapshot,process.env,true),nativeContext(snapshot,'stock')]);
  const items=stockProjection(snapshot,releasedVariants(snapshot,data));
  const values={};
  for(const v of snapshot.fields.variants.filter(v=>!v.retired)){
    const base=pricing.prices.filter(p=>p.id===v.id&&p.currency==='USD'&&!p.restricted&&!p.list&&!p.region);
    const item=items.find(i=>i.id===v.id&&i.sku===v.sku);
    if(base.length!==1||!Number.isSafeInteger(base[0].amount)||base[0].amount<0||!Number.isSafeInteger(item?.available))
      throw Error('Unverified commerce');
    values[v.id]={amount:base[0].amount,available:item.available};
  }
  return values;
}
// The scoped read token can resolve one active SKU. Never return drafts, supplier data or media.
export async function cartOffer(rows,variantId,commerce=releasedCommerce){
  if(!/^variant_[A-Za-z0-9_-]{1,120}$/.test(variantId))return null;
  const matches=rows.map(r=>r.snapshot).filter(s=>s.fields.variants.some(v=>v.id===variantId&&!v.retired));
  if(matches.length!==1)return null;
  const snapshot=matches[0];
  const page=snapshot.pages.find(p=>p.locale==='en'&&!p.path.includes('/variant/'));
  const variant=page?.variants.find(v=>v.productID===variantId);
  if(!variant||!variant.name)return null;
  const price=(await commerce(snapshot))[variantId];
  if(!Number.isSafeInteger(price?.amount)||price.amount<0||!Number.isSafeInteger(price.available)||price.available<0)return null;
  return {variantId,productId:snapshot.id,name:variant.name,path:page.path,amount:price.amount,available:price.available};
}
export async function publishedProduct(pool,path){
  const result=await resolveProduct(pool,path);
  if(!result||result.gone){
    // Persist only reserved handles. Arbitrary paths, query strings and request identities stay out of diagnostics.
    await pool.query(`INSERT INTO wearable_draft.product_route_failure AS f(route,status)
      VALUES(coalesce((SELECT path FROM wearable_draft.product_route WHERE path=$1),''),$2)
      ON CONFLICT(route,status) DO UPDATE SET hits=f.hits+1,last_seen=now()`,[path,result?.gone?410:404])
      .catch(()=>{});
  }
  return result;
}
async function resolveProduct(pool,path){
  const {rows}=await pool.query(`SELECT r.snapshot,r.activated_at FROM wearable_draft.product_release r
    JOIN wearable_draft.product_proposal p USING(id) WHERE r.state='active' AND p.status<>'archived' ORDER BY r.id`);
  return resolveReleasePath(rows,path,async base=>{
    const gone=await pool.query(`SELECT 1 FROM wearable_draft.product_release WHERE state='withdrawn'
    AND snapshot->'pages' @> $1::jsonb LIMIT 1`,[JSON.stringify([{path:base}])]);
    return gone.rowCount>0;
  });
}

// The independent reader never runs the admin route-failure writer.
export async function resolveReleasePath(rows,path,wasWithdrawn){
  if(path.startsWith('/cart-offer/'))return cartOffer(rows,path.slice('/cart-offer/'.length));
  const pages=rows.flatMap(({snapshot})=>snapshot.pages.map(p=>p.path));
  if(path==='/browse'||path.startsWith('/browse?'))return browseProducts(rows,path,releasedCommerce);
  if(path==='/collection'||path.startsWith('/collection?')){
    const url=new URL(path,'https://local.internal');
    const category=url.searchParams.get('category'),collection=url.searchParams.get('collection');
    const list=[],introductions=new Set();
    if(category!==null&&collection!==null||category===''||collection==='')return null;
    for(const {snapshot:s} of rows){
      if(category&&s.fields.category!==category||collection&&!s.fields.collections?.split(',').map(v=>v.trim()).includes(collection))continue;
      const page=s.pages.find(p=>p.locale==='en'&&!p.path.includes('/variant/'));
      if(!page)continue;
      const intro=category?s.fields.categoryIntro:collection&&s.fields.collections===collection?s.fields.collectionIntro:null;
      if(intro)introductions.add(intro);
      const live=await releasedCommerce(s);
      list.push(collectionItem(s,page,live));
    }
    const count=Math.max(1,Math.ceil(list.length/20));
    const curated={category,collection,pages:count,available:list.reduce((a,p)=>a+p.available,0),description:introductions.size===1?[...introductions][0]:null};
    const page=Number(url.searchParams.get('page')||1);
    if(category||collection){
      if(!facetPage(path,[curated]))return null;
    }else if(path!=='/collection'&&(!/^\/collection\?page=[1-9]\d?$/.test(path)||page>count))return null;
    return {heading:category||collection||'Products',intro:curated.description,list:list.slice((page-1)*20,page*20),page,count};
  }
  const parsed=parseGalleryPath(path);
  if(!parsed)return null;
  const {base,selection}=parsed;
  for(const {snapshot:s,activated_at} of rows){
    const redirect=s.routes.find(r=>r.path===base)?.redirect;
    if(redirect&&pages.includes(redirect))return selection?null:{redirect};
    const page=s.pages.find(p=>p.path===base);
    if(!page)continue;
    const policy=s.discovery.pages.find(p=>p.path===base);
    const canonical=new URL(policy.canonical);
    if(canonical.pathname!==base&&!rows.some(({snapshot:other})=>other.discovery.pages.some(target=>
      target.path===canonical.pathname&&target.canonical===policy.canonical&&!target.variant&&target.locale===policy.locale)))
      throw Error('Withdrawn canonical target');
    const media=releasedGallery(s,page,selection);
    if(!media)return null;
    const image=media.selected;
    const [{files},values]=await Promise.all([image?assetRequest(s.id,{id:'private-reader'},{action:'derivative',asset:image.asset}).catch(()=>({files:null})):Promise.resolve({files:null}),releasedCommerce(s)]);
    const original=page.variants;
    const prices=Object.fromEntries(original.map(v=>[v.productID,values[v.productID]]));
    return {page,policy,prices,revision:s.revision,updated:activated_at,links:s.links.filter(l=>pages.includes(l.path)),
      gallery:media.gallery,primaryMedia:media.primary,selectedMedia:image?.index??null,
      image:files?{alt:image.alt,files}:null,variants:s.discovery.pages.filter(p=>p.variant&&p.locale===page.locale)
        .map(v=>({path:v.path,name:s.pages.find(p=>p.path===v.path)?.variants[0]?.name}))};
  }
  return await wasWithdrawn(base)?{gone:true}:null;
}
