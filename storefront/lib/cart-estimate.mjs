import {CartConflict} from '../../src/customer-cart.mjs';
import {customerLoginLimiter} from '../../src/customer-login-limiter.mjs';
import {quoteContext} from '../../src/checkout-quote-policy.mjs';
import {checkoutTotals} from '../../src/checkout-totals.mjs';
import {sandboxLineRates} from './sandbox-rates.mjs';
import {esc,usd} from './product-page.mjs';

const states=new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));

export function ratesConfigured(env){
 return env.CHECKOUT_SANDBOX_ENABLED==='true'&&env.SHIPPO_TEST_TOKEN?.startsWith('shippo_test_')&&
   env.STRIPE_TEST_SECRET_KEY?.startsWith('sk_test_')&&!!env.SHIPPO_TEST_ORIGIN&&!!env.SHIPPO_TEST_PARCEL;
}

export function estimateInput(data){
 const keys=['action','revision','state','postalCode','street1','city'];
 if(data.size!==keys.length||keys.some(key=>data.getAll(key).length!==1)||data.get('action')!=='estimate')return null;
 const revision=data.get('revision'),state=data.get('state').trim().toUpperCase(),postalCode=data.get('postalCode').trim();
 const street1=data.get('street1'),city=data.get('city');
 if(!/^[1-9]\d{0,9}$/.test(revision)||!states.has(state)||!/^\d{5}(-\d{4})?$/.test(postalCode)||
   [street1,city].some(v=>!v.trim()||v.length>100||/[\x00-\x1f\x7f]/.test(v)))return null;
 return {kind:'estimate',revision:Number(revision),destination:{country:'US',state,postalCode,street1:street1.trim(),city:city.trim()}};
}

function checkedLines(cart,revision){
 if(cart.revision!==revision||!cart.items.length||cart.subtotal===null)throw new CartConflict('Stale cart');
 const lines=cart.items.map(({variantId,quantity,amount,valid})=>{
   if(!valid||!Number.isSafeInteger(quantity)||quantity<1||!Number.isSafeInteger(amount)||amount<=0||amount%quantity)
     throw new CartConflict('Unverified item');
   return {sku:variantId,quantity,unitPriceCents:amount/quantity};
 });
 const {subtotalCents}=checkoutTotals({lines,shippingCents:0,taxCents:0});
 if(subtotalCents!==cart.subtotal||lines.reduce((n,l)=>n+l.quantity,0)>20)throw new CartConflict('Unverified cart');
 return lines;
}

export async function cartEstimate({read,session,pool,action,env,fetchImpl}){
 const {revision,destination}=action;
 if(!ratesConfigured(env))throw Error('Rates unavailable');
 if(!await customerLoginLimiter(pool).allow('sandbox-quote:'+session.customerId))return null;
 const cart=await read(),lines=checkedLines(cart,revision);
 const context=quoteContext({lines,destination});
 const rates=await sandboxLineRates(lines,destination,{env,fetchImpl});
 // Never hold a PostgreSQL lock during rate requests. Recheck prices, ownership and stock afterward.
 const current=await read();
 if(quoteContext({lines:checkedLines(current,revision),destination})!==context||rates.expires_at<=Date.now())
   throw new CartConflict('Estimate expired');
 return {cart:current,rates};
}

export function estimateSection(revision,rates){
 if(rates){
   const [service]=rates.shipping_options;
   return '<section class="estimate"><h2>Delivery estimate</h2><p>'+esc(service.carrier)+' · '+esc(service.service)+'</p>'+
    '<p>Shipping <strong>'+usd(rates.shipping_cents)+'</strong></p><p>Estimated tax <strong>'+usd(rates.tax_cents)+'</strong></p>'+
    '<p class="cart-total">Estimated total <strong>'+usd(rates.total_cents)+'</strong></p>'+
    '<p>Test estimate valid until '+esc(new Date(rates.expires_at).toUTCString())+'. No order was placed.</p>'+
    '<a href="/cart">Change test address</a></section>';
 }
 return '<section class="estimate"><h2>Delivery estimate</h2>'+
  '<p>Use a fictional US address. This sends the address to Shippo and Stripe Tax in test mode.</p>'+
  '<form method="post" action="/cart" autocomplete="off"><input type="hidden" name="revision" value="'+revision+'">'+
  '<label>Street address<input name="street1" required maxlength="100"></label><label>City<input name="city" required maxlength="100"></label>'+
  '<label>State<select name="state" required><option value="">Select state</option>'+[...states].map(s=>'<option>'+s+'</option>').join('')+'</select></label>'+
  '<label>ZIP code<input name="postalCode" required maxlength="10" pattern="[0-9]{5}(-[0-9]{4})?" inputmode="numeric"></label>'+
  '<button class="button" type="submit" name="action" value="estimate">Estimate shipping and tax</button></form></section>';
}
