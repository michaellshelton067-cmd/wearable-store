import {timingSafeEqual} from 'node:crypto';
import {assetRequest} from './product-assets.mjs';
import {priceContext} from './product-pricing.mjs';
import {observeStock} from './product-stock.mjs';
import {facetPage} from './product-links.mjs';

export function privateProductRequest(headers){
  const token=process.env.PRODUCT_READ_TOKEN;
  if(!token||! /^(?:[a-f0-9]{64})$/.test(token)||token===process.env.ADMIN_ACCESS_TOKEN)return false;
  const supplied=Buffer.from(headers.authorization||''),expected=Buffer.from('Bearer '+token);
  return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
}

async function commerce(pool,snapshot){
  const [pricing,stock]=await Promise.all([priceContext(snapshot),observeStock(pool,snapshot)]);
  const values={};
  for(const v of snapshot.fields.variants.filter(v=>!v.retired)){
    const base=pricing.prices.filter(p=>p.id===v.id&&p.currency==='USD'&&!p.restricted&&!p.list&&!p.region);
    const item=stock.items.find(i=>i.id===v.id&&i.sku===v.sku);
    if(base.length!==1||!Number.isSafeInteger(base[0].amount)||base[0].amount<0||!Number.isSafeInteger(item?.available))
      throw Error('Unverified commerce');
    values[v.id]={amount:base[0].amount,available:item.available};
  }
  return values;
}
export async function publishedProduct(pool,path){
  const {rows}=await pool.query(`SELECT r.snapshot,r.activated_at FROM wearable_draft.product_release r
    JOIN wearable_draft.product_proposal p USING(id) WHERE r.state='active' AND p.status<>'archived' ORDER BY r.id`);
  const pages=rows.flatMap(({snapshot})=>snapshot.pages.map(p=>p.path));
  if(path==='/collection'||path.startsWith('/collection?')){
    const url=new URL(path,'https://local.internal');
    const category=url.searchParams.get('category'),collection=url.searchParams.get('collection');
    const list=[];
    for(const {snapshot:s} of rows){
      if(category&&s.fields.category!==category||collection&&!s.fields.collections?.split(',').map(v=>v.trim()).includes(collection))continue;
      const page=s.pages.find(p=>p.locale==='en'&&!p.path.includes('/variant/'));
      if(!page)continue;
      const live=await commerce(pool,s);
      list.push({name:page.name,path:page.path,description:page.metadata.description,
        available:Object.values(live).reduce((a,v)=>a+v.available,0)});
    }
    const count=Math.max(1,Math.ceil(list.length/20));
    const curated={category,collection,pages:count,available:list.reduce((a,p)=>a+p.available,0),description:list[0]?.description};
    const page=Number(url.searchParams.get('page')||1);
    if(category||collection){
      if(!facetPage(path,[curated]))return null;
    }else if(path!=='/collection'&&(!/^\/collection\?page=[1-9]\d?$/.test(path)||page>count))return null;
    return {list:list.slice((page-1)*20,page*20),page,count};
  }
  for(const {snapshot:s,activated_at} of rows){
    const redirect=s.routes.find(r=>r.path===path)?.redirect;
    if(redirect&&pages.includes(redirect))return {redirect};
    const page=s.pages.find(p=>p.path===path);
    if(!page)continue;
    const policy=s.discovery.pages.find(p=>p.path===path);
    const image=s.fields.gallery.find(g=>g.role==='primary');
    const [{files},values]=await Promise.all([assetRequest(s.id,{id:'private-reader'},{action:'derivative',asset:image.asset}),commerce(pool,s)]);
    const original=page.variants;
    const prices=Object.fromEntries(original.map(v=>[v.productID,values[v.productID]]));
    return {page,policy,prices,revision:s.revision,updated:activated_at,links:s.links.filter(l=>pages.includes(l.path)),
      image:{alt:image.alt,files},variants:s.discovery.pages.filter(p=>p.variant&&p.locale===page.locale)
        .map(v=>({path:v.path,name:s.pages.find(p=>p.path===v.path)?.variants[0]?.name}))};
  }
  const gone=await pool.query(`SELECT 1 FROM wearable_draft.product_release WHERE state='withdrawn'
    AND snapshot->'pages' @> $1::jsonb LIMIT 1`,[JSON.stringify([{path}])]);
  return gone.rowCount?{gone:true}:null;
}
