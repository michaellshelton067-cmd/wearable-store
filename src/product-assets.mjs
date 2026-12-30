import {createHmac,timingSafeEqual} from 'node:crypto';

function identityAssertion(actor,product,action,secret){
  if(!secret||!/^[a-f0-9]{64}$/.test(secret))throw Error('Private staff identity is not configured');
  const payload=Buffer.from(JSON.stringify({actor,product,action,expires:Date.now()+60000,
    permissions:action==='approve'?['media:approve']:[]})).toString('base64url');
  const signature=createHmac('sha256',secret).update(payload).digest('hex');
  return payload+'.'+signature;
}

export function isPrivatePayloadOrigin(origin,env=process.env){
  return origin instanceof URL&&origin.protocol==='http:'&&!origin.username&&!origin.password&&!!origin.port&&
    (/^([a-z0-9-]+\.)+railway\.internal$/.test(origin.hostname)||
      (env.STACK_CI_TEST==='true'&&origin.hostname==='127.0.0.1'));
}

export async function assetRequest(product,actor,input,env=process.env){
  if(!actor||typeof actor.id!=='string'||!actor.id||input.action==='approve'&&(!actor.can||!actor.can('approval')))throw Error('Approval permission required');
  const origin=new URL(env.PAYLOAD_INTERNAL_URL);
  const token=input.action==='derivative'&&env.PRODUCT_DERIVATIVE_TOKEN!==undefined?
    env.PRODUCT_DERIVATIVE_TOKEN:env.PRODUCT_ASSET_TOKEN;
  if(!token||!/^[a-f0-9]{64}$/.test(token)||token===env.PAYLOAD_READER_KEY||
    !isPrivatePayloadOrigin(origin,env))throw Error('Private CMS required');
  const assertion=identityAssertion(actor.id,product,input.action,env.PRODUCT_ASSET_IDENTITY_SECRET);
  const result=await fetch(new URL('/api/product-assets',origin),{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',
      'X-Product-Identity':assertion},
    redirect:'error',signal:AbortSignal.timeout(20000),body:JSON.stringify({...input,product})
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
