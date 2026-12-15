export async function nativeDraft(operation,title) {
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
    body:JSON.stringify({operation,title})
  });
  if(!response.ok)throw Error('Draft not confirmed');
  const {id}=await response.json();
  if(typeof id!=='string'||!/^prod_[a-zA-Z0-9]+$/.test(id))throw Error('Invalid product identity');
  return id;
}
