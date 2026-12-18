export async function nativeDraft(operation,title,matrix=[],release,revision,extend,promotion) {
  const url=new URL(process.env.MEDUSA_INTERNAL_URL);
  const token=process.env.MEDUSA_PRODUCT_DRAFT_TOKEN;
  const local=process.env.STACK_CI_TEST==='true' && url.hostname==='127.0.0.1';
  if(!/^http:$/.test(url.protocol)||!url.port||url.username||url.password||
    (!local&&!/^([a-z0-9-]+\.)+railway\.internal$/.test(url.hostname))||
    !token||!/^[a-f0-9]{64}$/.test(token)||token===process.env.MEDUSA_INTERNAL_READ_TOKEN)
    throw Error('Private draft provider required');
  const response=await fetch(new URL('/internal/product-drafts',url),{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({operation,title,release,revision,extend,promotion,variants:matrix.map(({sku,options})=>({sku,options}))})
  });
  if(!response.ok)throw Error('Draft not confirmed');
  const result=await response.json();
  if(promotion){
    if(!/^plist_[A-Za-z0-9]+$/.test(result.list))throw Error('Price list unavailable');
    return result.list;
  }
  if(release){
    if(result.id!==release||result.operation!==operation||result.revision!==revision)throw Error('Missing revision');
    return result;
  }
  const {id,variants}=result;
  if(typeof id!=='string'||!/^prod_[a-zA-Z0-9]+$/.test(id))throw Error('Invalid product identity');
  if(!Array.isArray(variants)||variants.length!==matrix.length)throw Error('Variant mismatch');
  const mapped=matrix.map(row=>{
    const matches=variants.filter(v=>v.sku===row.sku);
    if(matches.length!==1||!/^variant_[a-zA-Z0-9]+$/.test(matches[0].id))throw Error('Invalid variant identity');
    return {...row,id:matches[0].id};
  });
  return {id,mapped};
}
