// Restricted to disposable Medusa. Customer cart service owns the mapping and serializes writes.
export class OfferUnavailable extends Error {}
const id=(value,prefix)=>typeof value==='string'&&new RegExp('^'+prefix+'_[A-Za-z0-9_-]{1,120}$').test(value);
const cents=value=>{
  if(typeof value!=='number'||!Number.isFinite(value)||value<0)return null;
  const amount=Math.round(value*100);
  return Number.isSafeInteger(amount)&&Math.abs(value-amount/100)<1e-8?amount:null;
};
const fields='id,customer.id,region_id,sales_channel_id,currency_code,completed_at,items.id,items.variant_id,items.quantity,items.unit_price';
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
    if(response.status===404&&target.pathname.startsWith('/store/products/'))throw new OfferUnavailable('Product unavailable');
    if(!response.ok)throw Error('Native cart unavailable');
    return response.json();
  };
  function checked(data,session,expected){
    const c=data;
    if(!id(c?.id,'cart')||(expected&&c.id!==expected)||c.customer?.id!==session.customerId||
      (c.customer_id!==undefined&&c.customer_id!==session.customerId)||c.region_id!==region||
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
  async function offer(session,variantId){
    if(!allowed.has(variantId))throw Error('Invalid cart selection');
    const current=await resolveOffer(variantId);
    if(current?.variantId!==variantId||!id(current.productId,'prod')||!Number.isSafeInteger(current.amount)||current.amount<0||
      !Number.isSafeInteger(current.available)||current.available<0)throw new OfferUnavailable('Offer unavailable');
    const params=new URLSearchParams({region_id:region,sales_channel_id:channel,
      fields:'id,status,variants.id,variants.manage_inventory,variants.allow_backorder,variants.inventory_quantity,*variants.calculated_price'});
    const {product}=await request('/store/products/'+current.productId+'?'+params,session);
    const matches=product?.variants?.filter(v=>v.id===variantId);
    const v=matches?.[0];
    if(product?.id!==current.productId||product.status!=='published'||matches?.length!==1||
      v.manage_inventory!==true||v.allow_backorder!==false||!Number.isSafeInteger(v.inventory_quantity)||
      v.inventory_quantity<0||v.calculated_price?.currency_code!=='usd'||cents(v.calculated_price.calculated_amount)!==current.amount)
      throw new OfferUnavailable('Unverified channel offer');
    return {...current,available:Math.min(current.available,v.inventory_quantity)};
  }
  return {
    offer,
    async create(session){
      const data=await request('/store/carts?fields='+encodeURIComponent(fields),session,'POST',{region_id:region,sales_channel_id:channel});
      const cart=checked(data.cart,session);
      if(cart.items.length)throw Error('New cart not empty');
      return cart;
    },
    read,
    async setQuantity(session,cartId,variantId,quantity,beforeWrite=async()=>{}){
      if(!allowed.has(variantId)||!Number.isSafeInteger(quantity)||quantity<0||quantity>99)throw Error('Invalid cart selection');
      const before=await read(session,cartId),line=before.items.find(i=>i.variantId===variantId);
      const current=quantity?await offer(session,variantId):null;
      if(quantity&&(current.available<quantity||line&&line.unitAmount!==current.amount))throw new OfferUnavailable('Offer unavailable');
      if((line?.quantity??0)===quantity){
        return before;
      }
      const path=cartPath(cartId)+'/line-items';
      const itemPath=line?path+'/'+line.id:path;
      const expected=before.items.filter(i=>i.variantId!==variantId);
      if(quantity)expected.push({variantId,quantity,unitAmount:current.amount});
      await beforeWrite(expected);
      const data=await request(itemPath+'?fields='+encodeURIComponent(fields),session,quantity?'POST':'DELETE',
        quantity?(line?{quantity}:{variant_id:variantId,quantity}):undefined);
      const after=checked(quantity?data.cart:data.parent,session,cartId);
      const updated=after.items.find(i=>i.variantId===variantId);
      if((updated?.quantity??0)!==quantity||quantity&&updated.unitAmount!==current.amount)throw Error('Native cart outcome unverified');
      const untouched=items=>items.filter(i=>i.variantId!==variantId).sort((a,b)=>a.variantId.localeCompare(b.variantId));
      if(JSON.stringify(untouched(before.items))!==JSON.stringify(untouched(after.items)))throw Error('Unexpected cart change');
      return after;
    }
  };
}
