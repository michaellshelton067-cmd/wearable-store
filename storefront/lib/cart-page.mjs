import {estimateSection,estimateInput,ratesConfigured,cartEstimate} from './cart-estimate.mjs';
import {createHash} from 'node:crypto';
import {CartConflict,customerCart} from '../../src/customer-cart.mjs';
import {nativeSandboxCart,OfferUnavailable} from '../../src/native-sandbox-cart.mjs';
import {privateProductAccess,readProductProjection} from './private-product-client.mjs';
import {brandProfile} from './brand.mjs';
import {esc,headers,html,usd} from './product-page.mjs';
import {localCartEnabled} from './cart-config.mjs';

const reply=(body,status=200)=>html('en','Your cart','','<main class="shop-main"><div class="intro"><h1>Your cart</h1></div>'+
  body+'<p><a href="/collection">Continue shopping</a></p></main>',brandProfile('default'),false,true,status);
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
function renderCart({revision,items,subtotal},env,rates){
  if(!items.length)return reply('<p>Your cart is empty.</p>');
  const rows=items.map(item=>{
    const name=esc(item.name);
    const common=hidden('variant',item.variantId)+hidden('revision',revision);
    const update=item.valid?'<form method="post" action="/cart">'+common+
      '<label>Quantity<input aria-label="Quantity for '+name+'" name="quantity" type="number" required min="1" max="'+item.limit+'" value="'+item.quantity+'"></label>'+
      '<button type="submit" class="button" name="action" value="set">Update</button></form>':
      '<p role="alert">Price or availability changed. Remove this item and review the product again.</p>';
    return '<li><div><h2>'+name+'</h2><p>'+(item.valid?usd(item.amount):'Unavailable')+'</p></div><div class="cart-actions">'+update+
      '<form method="post" action="/cart">'+common+'<button type="submit" class="remove" name="action" value="remove" aria-label="Remove '+name+'">Remove</button></form></div></li>';
  }).join('');
  return reply('<ul class="cart-lines">'+rows+'</ul>'+(subtotal===null?'':'<p class="cart-total">Item subtotal <strong>'+usd(subtotal)+'</strong></p>')+
    (ratesConfigured(env)&&subtotal!==null&&items.every(i=>i.valid&&i.amount>0)&&items.reduce((n,i)=>n+i.quantity,0)<=20?estimateSection(revision,rates):'')+
    '<p class="notice">Test cart only. Checkout is disabled.</p>');
}

async function parseForm(request){
  const reader=request.body?.getReader();
  if(!reader)return null;
  const chunks=[];
  let size=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>1024){await reader.cancel();return null;}
    chunks.push(Buffer.from(value));
  }
  const data=new URLSearchParams(Buffer.concat(chunks).toString());
  const kind=data.get('action'),variantId=data.get('variant'),rev=data.get('revision'),q=data.get('quantity');
  if(kind==='estimate')return estimateInput(data);
  if(!['add','set','remove'].includes(kind)||!variantId||!/^variant_[A-Za-z0-9_-]{1,120}$/.test(variantId))return null;
  const keys=['action','variant',...(kind==='add'?[]:['revision']),...(kind==='set'?['quantity']:[])];
  if(data.size!==keys.length||keys.some(k=>data.getAll(k).length!==1))return null;
  if(kind==='add')return {kind,variantId};
  if(!/^(0|[1-9]\d{0,9})$/.test(rev)||kind==='set'&&!/^[1-9]\d?$/.test(q))return null;
  return {kind:'set',variantId,quantity:kind==='remove'?0:Number(q),revision:Number(rev)};
}

async function permitWrite(pool,owner){
  const key=createHash('sha256').update('cart:'+owner).digest('hex');
  const result=await pool.query(`INSERT INTO customer_login_limits AS l(bucket_key,window_start,attempts)
    VALUES($1,now(),1) ON CONFLICT(bucket_key) DO UPDATE SET
    attempts=CASE WHEN l.window_start<=now()-interval '1 minute' THEN 1 ELSE LEAST(l.attempts+1,31) END,
    window_start=CASE WHEN l.window_start<=now()-interval '1 minute' THEN now() ELSE l.window_start END RETURNING attempts`,[key]);
  return result.rows[0].attempts<=30;
}

export async function cartPage(request,{env=process.env,fetchImpl=fetch,authenticate,run=customerCart}){
  const fail=status=>new Response(null,{status,headers});
  if(!localCartEnabled(env))return fail(404);
  if(!privateProductAccess(request.headers.get('authorization'),env))
    return new Response('Private preview',{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="Private product review"'}});
  const url=new URL(request.url);
  // Next normalizes loopback URL hostnames to localhost. The HTTP Host must still match exactly.
  const origin=new URL(env.CUSTOMER_ALLOWED_ORIGIN);
  if(request.headers.get('host')!==origin.host||url.protocol!==origin.protocol||url.search)return fail(403);
  if(!['GET','POST'].includes(request.method))return fail(405);
  const write=request.method==='POST';
  if(write&&request.headers.get('origin')!==env.CUSTOMER_ALLOWED_ORIGIN)return fail(403);
  if(write&&request.headers.get('content-type')?.split(';')[0].trim()!=='application/x-www-form-urlencoded')return fail(415);
  try{
    const action=write?await parseForm(request):null;
    if(write&&!action)return fail(400);
    const estimating=action?.kind==='estimate';
    if(estimating&&!ratesConfigured(env))return fail(404);
    if(write&&!estimating&&!env.MEDUSA_CART_VARIANT_IDS.split(',').includes(action.variantId))return fail(400);
    const {session,pool}=await authenticate();
    if(write&&!estimating&&!await permitWrite(pool,session.customerId))return reply('<p role="alert">Too many changes. Try again in a minute.</p>',429);
    const native=nativeSandboxCart({env,fetchImpl,resolveOffer:async id=>{
      const r=await readProductProjection('/cart-offer/'+id,env,fetchImpl);
      if(r.status===404)return null;
      if(!r.ok)throw Error('Unavailable offer');
      return r.json();
    }});
    if(estimating){
      const estimate=await cartEstimate({read:()=>run(pool,session,native),session,pool,action,env,fetchImpl});
      if(!estimate)return reply('<p role="alert">Too many estimates. Try again in 15 minutes.</p>',429);
      return renderCart(estimate.cart,env,estimate.rates);
    }
    const result=await run(pool,session,native,action);
    return write?new Response(null,{status:303,headers:{...headers,Location:'/cart'}}):renderCart(result,env);
  }catch(error){
    if(error.message==='Authentication required')return reply('<p><a href="/account">Sign in</a> to use your test cart.</p>',401);
    if(error instanceof OfferUnavailable)return reply('<p role="alert">The current price or stock does not support this selection. <a href="/cart">Review your cart</a>.</p>',409);
    if(error instanceof CartConflict)return reply('<p role="alert">Your cart changed or an update is unconfirmed. <a href="/cart">Review your cart</a> before trying again.</p>',409);
    return reply('<p role="alert">Cart unavailable. <a href="/cart">Check your cart</a> before trying again.</p>',503);
  }
}
