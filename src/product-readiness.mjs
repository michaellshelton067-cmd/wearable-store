import {inspect} from '../admin/product-rules.mjs';
import {productProjection} from './product-schema.mjs';
import {assetRequest,galleryValid} from './product-assets.mjs';

export function checklist(row,locale,rights){
  const {translations,...base}=row.fields;
  const fields={...base,...translations?.[locale]?.content};
  const issues=[...inspect(fields).issues,...row.discovery.issues,...(row.overlap[locale]||[])];
  const page=row.discovery.pages.find(p=>p.locale===locale&&!p.variant);
  function flag(field,owner,reason,remedy,severity='blocker',evidence=row.revision){
    issues.push({version:1,field,owner,reason,remedy,severity,evidence});
  }
  if(!page?.canonical)flag('slug','seo','Missing localized canonical','Reserve a reachable localized handle');
  if(!fields.name?.trim()||locale!=='en'&&!translations?.[locale]?.content.name)
    flag('name','content','Missing localized H1','Supply the localized product name');
  if(row.categoryState?.archived)flag('category','merchandise','Required category archived','Choose an active category');
  if(!fields.category)flag('category','merchandise','Category missing','Assign a current category');
  if(row.links?.orphan)flag('collections','merchandise','Unreachable product','Add to a collection','warning');
  if(row.links?.cycle)flag('related','content','Circular relationship','Review contextual links','warning');
  if(row.links?.broken.length)flag('related','content','Broken related link','Choose an available page');
  const gallery=fields.gallery||[],image=gallery.find(g=>g.role==='primary');
  if(!rights||!image?.alt||!galleryValid(gallery,fields.variants))
    flag('gallery','media','Primary image or rights unverified','Assign an independently approved image with alternative text');
  const variants=fields.variants?.filter(v=>!v.retired)||[];
  if(!variants.length)flag('variants','commerce','No sellable identity','Map a native variant');
  const projection=page&&productProjection(row,page);
  if(!projection?.schema['@graph']?.some(p=>['Product','ProductGroup'].includes(p['@type'])))
    flag('variants','commerce','Missing product schema','Review variant identities');
  const feed=[];
  for(const variant of variants){
    const {id,sku,gtin,mpn}=variant;
    const inventory=row.inventory?.items?.find(i=>i.id===id&&i.sku===sku);
    const prices=row.pricing?.prices.filter(p=>p.id===id&&p.currency==='USD'&&!p.region&&!p.list&&!p.restricted);
    const amount=prices?.length===1?prices[0].amount:null;
    const requested=fields.prices?.find(p=>p.id===id&&!p.list&&!p.region&&p.currency==='USD');
    if(!Number.isSafeInteger(amount)||amount<0||(!amount&&!requested?.free)||requested&&requested.amount!==amount||
       row.pricing?.discrepancies?.some(d=>d.id===id))
      flag('prices','price','Native price missing or inconsistent','Reconcile the base currency price','blocker',sku);
    if(!Number.isSafeInteger(inventory?.available)||inventory.available<0)
      flag('inventory','commerce','Stock unavailable','Verify managed location levels','blocker',sku);
    if(!gtin&&!mpn)flag('variants','commerce','Optional manufacturer ID missing','Verify with supplier','warning',sku);
    feed.push({id,sku,gtin,mpn,amount,currency:'USD',available:inventory?.available??null,
      image:rights?image?.asset:null,link:page?.canonical??null});
  }
  return {locale,issues,ready:!issues.some(i=>i.severity==='blocker'),feed,
    sitemap:row.discovery.pages.filter(p=>p.locale===locale&&p.intended.index&&p.canonical)
      .map(p=>({url:p.canonical,lastModified:row.updated_at}))};
}
export async function readiness(row,actor){
  const rights=await Promise.all((row.fields.gallery||[]).map(({asset})=>
    assetRequest(row.id,actor,{asset,action:'check'}).then(r=>r.approved===true).catch(()=>false)));
  const locales=new Set(['en',...Object.keys(row.fields.translations||{})]);
  return [...locales].map(locale=>checklist(row,locale,rights.every(Boolean)));
}
export function shards(entries,size=50000){
  if(!Number.isSafeInteger(size)||size<1||size>50000)throw Error('Invalid shard size');
  return Array.from({length:Math.ceil(entries.length/size)},(_,i)=>entries.slice(i*size,(i+1)*size));
}
