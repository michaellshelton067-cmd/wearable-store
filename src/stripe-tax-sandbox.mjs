export function stripeTaxSandbox({secretKey,fetchImpl=fetch,clock=Date.now}){
 if(typeof secretKey!=='string'||!secretKey.startsWith('sk_test_'))throw Error('Stripe test key required');
 return {async quote({lines,destination,shippingCents,currency}){
  if(currency!=='usd'||destination.country!=='US'||!Number.isSafeInteger(shippingCents)||shippingCents<0||!Array.isArray(lines)||!lines.length)throw Error('Invalid tax input');
  const body=new URLSearchParams({currency:'usd','customer_details[address][country]':'US','customer_details[address][state]':destination.state,'customer_details[address][postal_code]':destination.postalCode,'customer_details[address_source]':'shipping','shipping_cost[amount]':String(shippingCents)});
  if(destination.street1)body.set('customer_details[address][line1]',destination.street1);
  if(destination.city)body.set('customer_details[address][city]',destination.city);
  lines.forEach((line,i)=>{const amount=line.unitPriceCents*line.quantity;if(!Number.isSafeInteger(amount)||amount<=0||!Number.isSafeInteger(line.quantity)||line.quantity<1||typeof line.sku!=='string')throw Error('Invalid tax line');body.set('line_items['+i+'][amount]',String(amount));body.set('line_items['+i+'][reference]',line.sku);body.set('line_items['+i+'][tax_behavior]','exclusive');});
  const response=await fetchImpl('https://api.stripe.com/v1/tax/calculations',{method:'POST',headers:{Authorization:'Bearer '+secretKey,'Content-Type':'application/x-www-form-urlencoded'},body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Stripe Tax request failed: '+response.status);
  const result=await response.json();
  if(result.livemode!==false||result.currency!=='usd'||typeof result.id!=='string'||!result.id.startsWith('taxcalc_')||!Number.isSafeInteger(result.tax_amount_exclusive)||result.tax_amount_exclusive<0)throw Error('Invalid tax calculation response');
  return {currency:'usd',amountCents:result.tax_amount_exclusive,reference:result.id,expiresAt:Math.min(clock()+300000,Number.isSafeInteger(result.expires_at)?result.expires_at*1000:Infinity)};
 }};
}
