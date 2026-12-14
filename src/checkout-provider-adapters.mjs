import {quoteContext,verifiedCheckoutQuote} from './checkout-quote-policy.mjs';
export async function requestCheckoutQuotes({lines,destination,shippingProvider,taxProvider,now=Date.now()}){
 const context=quoteContext({lines,destination});
 const input={lines:structuredClone(lines),destination:structuredClone(destination),currency:'usd'};
 const normalize=(raw)=>{
  if(!raw||raw.currency!=='usd'||!Number.isSafeInteger(raw.amountCents)||raw.amountCents<0||typeof raw.reference!=='string'||!raw.reference.trim()||!Number.isSafeInteger(raw.expiresAt)||raw.expiresAt<=now)throw Error('Invalid provider response');
  return {context,currency:'usd',amountCents:raw.amountCents,providerReference:raw.reference,expiresAt:Math.min(raw.expiresAt,now+300000)};
 };
 const shipping=normalize(await shippingProvider.quote(input));
 const tax=normalize(await taxProvider.quote({...input,shippingCents:shipping.amountCents}));
 const totals=verifiedCheckoutQuote({lines,destination,shipping,tax,now});
 return {shipping,tax,totals,expiresAt:Math.min(shipping.expiresAt,tax.expiresAt)};
}
