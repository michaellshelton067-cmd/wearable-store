// Server-only adapter for disposable Medusa acceptance. No public handler or payment/completion operation.
// The eventual caller must authenticate the customer, use its own stored cart ID, and serialize mutations.
const id=(value,prefix)=>typeof value==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9_-]{1,120}$').test(value);
const cents=value=>{
  if(typeof value!=='number'||!Number.isFinite(value)||value<0)return null;
  const amount=Math.round(value*100);
  return Number.isSafeInteger(amount)&&Math.abs(value-amount/100)<1e-8?amount:null;
};
const fields='id,customer_id,region_id,sales_channel_id,currency_code,completed_at,*items';
export function nativeSandboxCart({env=process.env,fetchImpl=fetch,resolveOffer}={}){
  if(env.NATIVE_CART_SANDBOX_ENABLED!=='true'||env.STACK_CI_TEST!=='true'||env.CI!=='true'||
    env.RAILWAY_ENVIRONMENT_ID||env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN)throw Error('Disposable cart only');
  const base=new URL(env.MEDUSA_CART_URL);
  const key=env.MEDUSA_CART_PUBLISHABLE_KEY,region=env.MEDUSA_CART_REGION_ID,channel=env.MEDUSA_CART_CHANNEL_ID;
  const allowed=new Set((env.MEDUSA_CART_VARIANT_IDS||'').split(','));
  if(base.origin!==env.MEDUSA_CART_URL||base.protocol!=='http:'||base.hostname!=='127.0.0.1'||!base.port||
    base.username||base.password||!key||!id(region,'reg')||!id(channel,'sc')||allowed.size>50||
    ![...allowed].every(v=>id(v,'variant'))||typeof resolveOffer!=='function')throw Error('Disposable cart configuration required');
  const identity=({customerId,accessToken}={})=>{
    if(!id(customerId,'cus')||typeof accessToken!=='string'||!accessToken||accessToken.length>8192)throw Error('Customer session required');
  };
  const request=async(path,session,method='GET',body)=>{
    identity(session);
    const target=new URL(path,base);
    if(target.origin!==base.origin)throw Error('Invalid cart endpoint');
    const response=await fetchImpl(target,{method,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+session.accessToken,'x-publishable-api-key':key,...(body?{'Content-Type':'application/json'}:{})},
      ...(body?{body:JSON.stringify(body)}:{})});
    if(!response.ok)throw Error('Native cart unavailable');
    return response.json();
  };
  function checked(data,session,expected){
    const c=data;
    if(!id(c?.id,'cart')||(expected&&c.id!==expected)||c.customer_id!==session.customerId||c.region_id!==region||
      c.sales_channel_id!==channel||c.currency_code!=='usd'||c.completed_at!==null||!Array.isArray(c.items)||c.items.length>50)
      throw Error('Cart ownership or scope mismatch');
    const seen=new Set();
    const items=c.items.map(item=>{
      const amount=cents(item.unit_price);
      if(!id(item.id,'cali')||!allowed.has(item.variant_id)||seen.has(item.variant_id)||
        !Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>99||amount===null)throw Error('Invalid native cart item');
      seen.add(item.variant_id);
      return {id:item.id,variantId:item.variant_id,quantity:item.quantity,unitAmount:amount};
    });
    return {id:c.id,items};
  }
  const cartPath=cartId=>{if(!id(cartId,'cart'))throw Error('Invalid server cart ID');return '/store/carts/'+cartId;};
  const read=async(session,cartId)=>checked((await request(cartPath(cartId)+'?fields='+encodeURIComponent(fields),session)).cart,session,cartId);
  return {
    async create(session){
      const data=await request('/store/carts?fields='+encodeURIComponent(fields),session,'POST',{region_id:region,sales_channel_id:channel});
      const cart=checked(data.cart,session);
      if(cart.items.length)throw Error('New cart not empty');
      return cart;
    },
    read,
    async setQuantity(session,cartId,variantId,quantity){
      if(!allowed.has(variantId)||!Number.isSafeInteger(quantity)||quantity<0||quantity>99)throw Error('Invalid cart selection');
      const before=await read(session,cartId),line=before.items.find(i=>i.variantId===variantId);
      let offer;
      if(quantity){
        // resolveOffer must derive this from server-approved active release and native stock, never browser input.
        offer=await resolveOffer(variantId);
        if(offer?.variantId!==variantId||!id(offer.productId,'prod')||!Number.isSafeInteger(offer.amount)||offer.amount<0||
          !Number.isSafeInteger(offer.available)||offer.available<quantity)throw Error('Offer unavailable');
        // Store API visibility under the disposable channel's key must also be proved.
        const {product}=await request('/store/products/'+offer.productId+'?fields=id,*variants&region_id='+region,session);
        if(product?.id!==offer.productId||!Array.isArray(product.variants)||!product.variants.some(v=>v.id===variantId))
          throw Error('Product is not available in the test channel');
      }
      if((line?.quantity??0)===quantity){
        if(quantity&&line.unitAmount!==offer.amount)throw Error('Native price mismatch');
        return before;
      }
      const path=cartPath(cartId)+'/line-items';
      const itemPath=line?path+'/'+line.id:path;
      const data=await request(itemPath+'?fields='+encodeURIComponent(fields),session,quantity?'POST':'DELETE',
        quantity?(line?{quantity}:{variant_id:variantId,quantity}):undefined);
      const after=checked(quantity?data.cart:data.parent,session,cartId);
      const updated=after.items.find(i=>i.variantId===variantId);
      if((updated?.quantity??0)!==quantity||quantity&&updated.unitAmount!==offer.amount)throw Error('Native cart outcome unverified');
      const untouched=items=>items.filter(i=>i.variantId!==variantId).sort((a,b)=>a.variantId.localeCompare(b.variantId));
      if(JSON.stringify(untouched(before.items))!==JSON.stringify(untouched(after.items)))throw Error('Unexpected cart change');
      return after;
    }
  };
}
