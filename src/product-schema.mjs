import {validGtin} from '../admin/variant-rules.mjs';
import {resolveMetadata} from '../admin/product-metadata.mjs';

export const serializeSchema=value=>JSON.stringify(value).replace(/[<>&\u2028\u2029]/g,
  c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));

function offer(row,v,url,seller){
  if(!url||!seller?.verified||!seller.name||row.status!=='active')return;
  const prices=row.pricing?.prices?.filter(p=>p.id===v.id&&!p.region&&!p.list&&!p.restricted&&p.currency==='USD');
  const inventory=row.inventory?.items?.filter(i=>i.id===v.id&&i.sku===v.sku);
  if(prices?.length!==1||inventory?.length!==1||row.pricing.discrepancies?.some(item=>item.id===v.id))return;
  const {amount,currency}=prices[0],{available}=inventory[0];
  const approved=row.fields.prices?.find(p=>p.id===v.id&&p.currency===currency&&!p.list&&!p.region);
  if(!Number.isSafeInteger(available)||available<0||!Number.isSafeInteger(amount)||amount<0||
    approved?.amount!==amount||(!amount&&!approved.free))return;
  return {'@type':'Offer',price:(amount/100).toFixed(2),priceCurrency:currency,url,
    availability:'https://schema.org/'+(available>0?'InStock':'OutOfStock'),
    seller:{'@type':'Organization',name:seller.name}};
}

export function productProjection(row,page,seller){
  const localized=row.fields.translations?.[page.locale]?.content||{};
  const fields={...row.fields,...localized};
  const metadata=resolveMetadata(fields);
  const url=page.canonical;
  const items=(fields.variants||[]).filter(v=>!v.retired&&(!page.variant||v.id===page.variant));
  const variants=items.map(v=>{
    const name=[fields.name,...Object.values(v.options)].filter(Boolean).join(' · ');
    const node={'@type':'Product','@id':url?url+'#'+v.id:'urn:medusa:'+v.id,productID:v.id,
      name,sku:v.sku,description:metadata.description,additionalProperty:Object.entries(v.options).map(([name,value])=>
        ({'@type':'PropertyValue',name,value}))};
    if(validGtin(v.gtin))node['gtin'+v.gtin.length]=v.gtin;
    if(v.mpn)node.mpn=v.mpn;
    if(url)node.url=url;
    const verified=offer(row,v,url,seller);
    if(verified)node.offers=verified;
    return node;
  });
  const graph=[];
  if(variants.length>1)graph.push({'@type':'ProductGroup',name:fields.name,productGroupID:row.id,
    description:metadata.description,variesBy:Object.keys(items[0].options),hasVariant:variants});
  else if(variants.length)graph.push(variants[0]);
  const crumbs=[{name:'Products',path:'/collection'},{name:fields.name,path:page.path}];
  if(url&&fields.name)graph.push({'@type':'BreadcrumbList',itemListElement:crumbs.map((c,i)=>({
    '@type':'ListItem',position:i+1,name:c.name,item:new URL(c.path,url).href}))});
  const labels={intro:'Introduction',features:'Features',description:'Description',specs:'Specifications',
    box:'In the box',compatibility:'Compatibility',sizing:'Sizing',delivery:'Delivery',returns:'Warranty and returns',
    faq:'Frequently asked questions',comparison:'Comparison'};
  const sections=Object.entries(labels).filter(([key])=>fields[key]?.trim()).map(([key,label])=>({label,text:fields[key]}));
  return {metadata,sections,name:fields.name,variants,crumbs,path:page.path,locale:page.locale,
    schema:{'@context':'https://schema.org','@graph':graph}};
}
