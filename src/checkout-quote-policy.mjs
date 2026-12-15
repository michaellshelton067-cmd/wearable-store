import {createHash} from 'node:crypto';
import {checkoutTotals} from './checkout-totals.mjs';
export function quoteContext({lines,destination}){
 if(!Array.isArray(lines)||!lines.length||!destination||destination.country!=='US'||typeof destination.postalCode!=='string'||!/^\d{5}(-\d{4})?$/.test(destination.postalCode)||typeof destination.state!=='string'||!/^[A-Z]{2}$/.test(destination.state))throw Error('Invalid checkout context');
 const normalized=lines.map(l=>{if(typeof l.sku!=='string'||!l.sku||!Number.isSafeInteger(l.quantity)||l.quantity<1||!Number.isSafeInteger(l.unitPriceCents)||l.unitPriceCents<0)throw Error('Invalid line');return [l.sku,l.quantity,l.unitPriceCents];}).sort((a,b)=>a[0].localeCompare(b[0]));
 if(new Set(normalized.map(l=>l[0])).size!==normalized.length)throw Error('Duplicate SKU');
 return createHash('sha256').update(JSON.stringify([normalized,destination.country,destination.state,destination.postalCode,destination.city,destination.street1])).digest('hex');
}
export function verifiedCheckoutQuote({lines,destination,shipping,tax,now=Date.now()}){
 const context=quoteContext({lines,destination});
 for(const quote of [shipping,tax]){
  if(!quote||quote.context!==context||quote.currency!=='usd'||typeof quote.providerReference!=='string'||!quote.providerReference.trim()||!Number.isSafeInteger(quote.expiresAt)||quote.expiresAt<=now)throw Error('Missing, expired or mismatched provider quote');
 }
 return checkoutTotals({lines,shippingCents:shipping.amountCents,taxCents:tax.amountCents});
}
