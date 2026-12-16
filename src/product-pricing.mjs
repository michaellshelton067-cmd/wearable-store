import {minorUnits} from '../admin/price-rules.mjs';
export async function nativeContext(row,kind,env=process.env){
  const token=env.MEDUSA_INTERNAL_READ_TOKEN;
  const url=new URL(env.MEDUSA_INTERNAL_URL);
  if(!token||token.length<32||url.protocol!=='http:'||url.username||url.password||!url.port||
    !(/^([a-z0-9-]+\.)+railway\.internal$/.test(url.hostname)||
      (env.STACK_CI_TEST==='true'&&url.hostname==='127.0.0.1')))throw Error('Missing private provider');
  const response=await fetch(new URL('/internal/product-'+kind+'?id='+encodeURIComponent(row.id),url),
    {headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('Pricing unavailable');
  return response.json();
}
export function releasedVariants(row,data){
  if(!Array.isArray(data.variants))throw Error('Invalid native variants');
  const ids=new Set(row.fields.variants.map(v=>v.id));
  if(ids.size!==row.fields.variants.length)throw Error('Duplicate released identity');
  return {...data,variants:data.variants.filter(v=>ids.has(v.id))};
}
export async function priceContext(row,env=process.env,released=false){
  const source=await nativeContext(row,'pricing',env);
  const data=released?releasedVariants(row,source):source;
  const variants=row.fields.variants||[];
  if(data.id!==row.id||!Array.isArray(data.variants)||data.variants.length!==variants.length||
    !Array.isArray(data.regions)||!Array.isArray(data.lists))throw Error('Unverified price scope');
  const prices=[];
  for(const v of variants){
    const found=data.variants.filter(r=>r.id===v.id);
    if(found.length!==1||!Array.isArray(found[0].prices))throw Error('Unverified variant');
    for(const p of found[0].prices){
      const currency=p.currency_code.toUpperCase(),amount=minorUnits(p.amount,currency);
      prices.push({id:v.id,currency,amount,list:p.price_list_id||null,
        region:p.rules?.region_id||null,restricted:!!(p.min_quantity||p.max_quantity||
          Object.keys(p.rules||{}).some(k=>k!=='region_id'))});
    }
  }
  return {prices,regions:data.regions,lists:data.lists};
}
export function validPriceScope(row,context,prices){
  return prices.every(p=>row.fields.variants?.some(v=>v.id===p.id)&&
    (!p.region||context.regions.some(r=>r.id===p.region&&r.currency_code.toUpperCase()===p.currency))&&
    (!p.list||context.lists.some(l=>l.id===p.list))&&
    context.regions.some(r=>r.currency_code.toUpperCase()===p.currency));
}
