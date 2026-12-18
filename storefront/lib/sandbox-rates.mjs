import {requestCheckoutQuotes} from '../../src/checkout-provider-adapters.mjs';
import {shippoSandbox} from '../../src/shippo-sandbox.mjs';
import {stripeTaxSandbox} from '../../src/stripe-tax-sandbox.mjs';

function address(value){
 if(typeof value!=='string'||!value.trim()||value.length>100||/[\x00-\x1f]/.test(value))throw Error('Invalid address');
 return value.trim();
}

export async function sandboxRates(cart,input,{env=process.env,fetchImpl=fetch}={}){
 if(env.CHECKOUT_SANDBOX_ENABLED!=='true'||env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN)
  throw Error('Sandbox rates disabled');
 const lines=cart.lines.map(line=>{
  if(line.price_basis!=='entered-draft')throw Error('Missing entered draft price');
  return {sku:'OR5-'+line.id.toUpperCase()+'-'+line.size,quantity:line.qty,unitPriceCents:line.draft_unit_cents};
 });
 return sandboxLineRates(lines,input,{env,fetchImpl});
}

// Only server-validated cart lines belong here. A line reference can be a native variant ID.
export async function sandboxLineRates(lines,input,{env=process.env,fetchImpl=fetch}={}){
 if(env.CHECKOUT_SANDBOX_ENABLED!=='true'||env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN)
  throw Error('Sandbox rates disabled');
 const destination={country:input.country,state:input.state,postalCode:input.postalCode,
  city:address(input.city),street1:address(input.street1)};
 const origin=JSON.parse(env.SHIPPO_TEST_ORIGIN);
 const parcel=JSON.parse(env.SHIPPO_TEST_PARCEL);
 const units=lines.reduce((sum,line)=>sum+line.quantity,0);
 if(units>20)throw Error('Too many parcels');
 const shipping=shippoSandbox({token:env.SHIPPO_TEST_TOKEN,fetchImpl});
 const taxProvider=stripeTaxSandbox({secretKey:env.STRIPE_TEST_SECRET_KEY,fetchImpl});
 let selected;
 const shippingProvider={async quote(){
  const rates=await shipping.rates({origin,parcels:Array(units).fill(parcel),
   destination:{name:'Sandbox customer',country:'US',state:destination.state,zip:destination.postalCode,
    city:destination.city,street1:destination.street1}});
  selected=rates.filter(rate=>rate.carrier&&rate.service&&rate.reference).sort((a,b)=>a.amountCents-b.amountCents)[0];
  if(!selected)throw Error('No sandbox shipping options');
  return selected;
 }};
 const result=await requestCheckoutQuotes({lines,destination,shippingProvider,taxProvider});
 if(result.expiresAt<=Date.now())throw Error('Expired quote');
 return {sandbox:true,shipping_cents:result.totals.shippingCents,tax_cents:result.totals.taxCents,
  total_cents:result.totals.totalCents,expires_at:result.expiresAt,
  shipping_options:[{carrier:selected.carrier,service:selected.service,amount_cents:selected.amountCents}]};
}
