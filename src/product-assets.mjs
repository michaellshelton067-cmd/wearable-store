export async function assetRequest(product,actor,input,env=process.env){
  const origin=new URL(env.PAYLOAD_INTERNAL_URL);
  const token=input.action==='derivative'&&env.PRODUCT_DERIVATIVE_TOKEN!==undefined?
    env.PRODUCT_DERIVATIVE_TOKEN:env.PRODUCT_ASSET_TOKEN;
  if(!token||!/^[a-f0-9]{64}$/.test(token)||token===env.PAYLOAD_READER_KEY||
    origin.protocol!=='http:'||origin.username||origin.password||!origin.port||
    !(/^([a-z0-9-]+\.)+railway\.internal$/.test(origin.hostname)||
      (env.STACK_CI_TEST==='true'&&origin.hostname==='127.0.0.1')))throw Error('Private CMS required');
  const result=await fetch(new URL('/api/product-assets',origin),{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    redirect:'error',signal:AbortSignal.timeout(20000),body:JSON.stringify({...input,actor:actor.id,product})
  });
  if(!result.ok)throw Error('Asset request rejected');
  return result.json();
}
export function galleryValid(gallery,variants){
  const seen=new Set();
  return Array.isArray(gallery)&&gallery.length<=20&&gallery.every(item=>{
    if(!item||Object.keys(item).some(k=>!['asset','role','alt','variant'].includes(k))||
      typeof item.asset!=='string'||!/^[a-f0-9]{64}$/.test(item.asset)||seen.has(item.asset)||
      !['primary','detail','decorative'].includes(item.role)||typeof item.alt!=='string'||item.alt.length>160||
      /[<>]/.test(item.alt)||(item.role==='decorative'?item.alt!=='':!item.alt.trim())||
      item.variant!==undefined&&!variants?.some(v=>v.id===item.variant))return false;
    seen.add(item.asset);
    return true;
  })&&gallery.filter(g=>g.role==='primary').length<=1;
}
