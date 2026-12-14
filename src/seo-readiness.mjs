import {catalog} from './commerce.mjs';
import {products,validGtin} from './catalog-intelligence.mjs';
import {projectEditorial} from './editorial-projection.mjs';
export function seoReadiness(rows,editorial){
 if(!Array.isArray(rows)||rows.length!==catalog.length)throw Error('Invalid catalog snapshot');
 const map=new Map(rows.map(r=>[r.sku,r]));
 if(map.size!==catalog.length)throw Error('Duplicate catalog SKU');
 const pages=projectEditorial(editorial).pages;
 const editorialMap=new Map(pages.map(p=>[p.id,p]));
 const gtins=new Map();
 for(const r of rows)if(validGtin(r.gtin))gtins.set(r.gtin,(gtins.get(r.gtin)||0)+1);
 const variants=catalog.map(v=>{
  const r=map.get(v.sku);
  if(!r||r.size!==v.size||r.finish!==v.finish||r.reference_price_cents!==v.unit_price_cents||!Number.isSafeInteger(r.revision)||r.revision<0)throw Error('Invalid catalog record');
  const checks={gtin:validGtin(r.gtin)&&gtins.get(r.gtin)===1,price:Number.isSafeInteger(r.retail_price_cents)&&r.retail_price_cents>0,stock:Number.isSafeInteger(r.stock_quantity)&&r.stock_quantity>=0,source:typeof r.source_note==='string'&&!!r.source_note.trim(),editorial:editorialMap.get(v.id).title!==null};
  return {sku:v.sku,finish:v.finish,size:v.size,path:'/oura-ring-5/'+v.id+'?size='+v.size,revision:r.revision,checks,missing:Object.keys(checks).filter(k=>!checks[k]),eligible:false};
 });
 const counts=Object.fromEntries(['gtin','price','stock','source','editorial'].map(k=>[k,variants.filter(v=>v.checks[k]).length]));
 return {mode:'private-draft',indexing_enabled:false,external_sync:false,eligible_count:0,variant_count:variants.length,fields_complete:variants.filter(v=>v.missing.length===0).length,counts,blockers:['Public seller identity and product/media rights not verified','Live checkout and payment eligibility not verified','Public landing URLs, image rights, shipping and return policies not verified','Live inventory and pricing synchronization not verified'],pages:products.map(p=>({id:p.id,path:'/oura-ring-5/'+p.id,editorial_ready:editorialMap.get(p.id).title!==null})),variants};
}
export function structuredDataPreview(){
 return {'@context':'https://schema.org','@type':'ProductGroup',name:'Oura Ring 5',productGroupID:'OR5',variesBy:['https://schema.org/color','https://schema.org/size'],hasVariant:catalog.map(v=>({'@type':'Product',name:'Oura Ring 5 – '+v.finish+' – Size '+v.size,sku:v.sku,color:v.finish,size:String(v.size)}))};
}
