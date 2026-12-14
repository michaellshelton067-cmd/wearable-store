import {createHmac,timingSafeEqual,randomUUID,createHash} from 'node:crypto';
import {quote} from './commerce.mjs';
const safeRef=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
export function sandboxCheckout(input){
 if(!input||!safeRef(input.reference))throw Error('Invalid checkout reference');
 const cart=quote({items:input.items});
 if(cart.subtotal_cents<50||cart.subtotal_cents>100000000)throw Error('Invalid checkout amount');
 return {reference:input.reference,amount_cents:cart.subtotal_cents,currency:'usd',items:cart.lines.map(r=>({sku:r.sku,quantity:r.qty,unit_amount:r.unit_price_cents})),mode:'sandbox',inventory_verified:false,fulfillment_enabled:false};
}
export async function stripeSandboxSession(input,{env=process.env,fetchImpl=fetch}={}){
 const draft=sandboxCheckout(input),key=env.STRIPE_TEST_SECRET_KEY;
 if(env.PAYMENT_SANDBOX_ENABLED!=='true'||typeof key!=='string'||!/^sk_test_[A-Za-z0-9]+$/.test(key))throw Error('Sandbox provider not configured');
 const origin=env.SANDBOX_RETURN_ORIGIN;
 const u=new URL(origin||'http://127.0.0.1:13000');
 if(u.protocol!=='http:'||u.hostname!=='127.0.0.1'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Invalid sandbox return origin');
 const data=new URLSearchParams({mode:'payment',success_url:u.origin+'/sandbox-result?session_id={CHECKOUT_SESSION_ID}',cancel_url:u.origin+'/',client_reference_id:draft.reference,'metadata[mode]':'sandbox'});
 draft.items.forEach((item,i)=>{const p='line_items['+i+']';data.set(p+'[quantity]',String(item.quantity));data.set(p+'[price_data][currency]','usd');data.set(p+'[price_data][unit_amount]',String(item.unit_amount));data.set(p+'[price_data][product_data][name]',item.sku+' (test only)');});
 const idem=createHash('sha256').update(JSON.stringify(draft)).digest('hex');
 const r=await fetchImpl('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':idem},body:data,redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Sandbox provider unavailable');
 const result=await r.json();
 if(result.livemode!==false||typeof result.id!=='string'||!/^cs_test_[A-Za-z0-9_]+$/.test(result.id)||typeof result.url!=='string')throw Error('Invalid sandbox provider response');
 const target=new URL(result.url);if(target.protocol!=='https:'||target.hostname!=='checkout.stripe.com'||target.username||target.password)throw Error('Invalid sandbox checkout URL');
 return {...draft,session_id:result.id,checkout_url:result.url,live_payment_enabled:false};
}
export function verifyStripeEvent(raw,header,secret,now=Date.now()){
 if(!Buffer.isBuffer(raw)||raw.length>65536||typeof secret!=='string'||!secret.startsWith('whsec_')||typeof header!=='string'||header.length>2048)throw Error('Invalid webhook signature');
 const fields=header.split(',').map(x=>x.split('='));const times=fields.filter(x=>x[0]==='t');const t=Number(times[0]?.[1]);
 if(times.length!==1||!Number.isSafeInteger(t)||Math.abs(Math.floor(now/1000)-t)>300)throw Error('Invalid webhook timestamp');
 const expected=createHmac('sha256',secret).update(String(t)+'.').update(raw).digest();
 if(!fields.some(([k,v])=>k==='v1'&&/^[a-f0-9]{64}$/.test(v||'')&&timingSafeEqual(expected,Buffer.from(v,'hex'))))throw Error('Invalid webhook signature');
 const e=JSON.parse(raw.toString('utf8'));
 if(e.livemode!==false||typeof e.id!=='string'||!/^evt_[A-Za-z0-9_]{1,100}$/.test(e.id)||typeof e.type!=='string')throw Error('Invalid sandbox event');
 return {id:e.id,type:e.type,mode:'sandbox',object_id:typeof e.data?.object?.id==='string'&&/^cs_test_[A-Za-z0-9_]+$/.test(e.data.object.id)?e.data.object.id:null};
}
export const sandboxSchema=`
CREATE TABLE IF NOT EXISTS wearable_draft.sandbox_events (
 event_id text PRIMARY KEY,event_type text NOT NULL,session_id text, received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wearable_draft.sandbox_sessions (
 reference text PRIMARY KEY,session_id text UNIQUE NOT NULL,amount_cents integer NOT NULL CHECK(amount_cents>0),
 created_at timestamptz NOT NULL DEFAULT now()
);`;
export function sandboxStore(pool){
 return {
 async save(session){const r=await pool.query('INSERT INTO wearable_draft.sandbox_sessions(reference,session_id,amount_cents) VALUES($1,$2,$3) ON CONFLICT(reference) DO NOTHING RETURNING reference',[session.reference,session.session_id,session.amount_cents]);if(!r.rowCount){const old=(await pool.query('SELECT session_id,amount_cents FROM wearable_draft.sandbox_sessions WHERE reference=$1',[session.reference])).rows[0];if(old?.session_id!==session.session_id||old?.amount_cents!==session.amount_cents)throw Error('Revision conflict; checkout reference already used');}return session;},
 async ingest(event){const r=await pool.query('INSERT INTO wearable_draft.sandbox_events(event_id,event_type,session_id) VALUES($1,$2,$3) ON CONFLICT(event_id) DO NOTHING RETURNING event_id',[event.id,event.type,event.object_id]);return {accepted:true,duplicate:r.rowCount===0,fulfillment_enabled:false};}
 };
}
