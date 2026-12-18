import {catalog} from './commerce.mjs';
const safePrice=n=>Number.isSafeInteger(n)&&n>0&&n<=1000000000;
export function projectDraftCatalog(rows){
 if(!Array.isArray(rows)||rows.length!==catalog.length)throw Error('Draft catalog incomplete');
 const map=new Map(rows.map(r=>[r.sku,r]));
 if(map.size!==catalog.length)throw Error('Draft catalog incomplete');
 const variants=catalog.map(v=>{
  const r=map.get(v.sku);
  if(!r||r.size!==v.size||r.finish!==v.finish||r.reference_price_cents!==v.unit_price_cents||!Number.isSafeInteger(r.revision)||r.revision<0)throw Error('Draft catalog inconsistent');
  return {id:v.id,size:v.size,sku:v.sku,reference_price_cents:v.unit_price_cents,draft_price_cents:safePrice(r.retail_price_cents)?r.retail_price_cents:null,revision:r.revision};
 });
 return {schema_version:1,mode:'private-draft',currency:'USD',variants,checkout_available:false,inventory_verified:false};
}
