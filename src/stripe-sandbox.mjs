export function stripeSandbox({secretKey,fetchImpl=fetch}){
 if(typeof secretKey!=='string'||!secretKey.startsWith('sk_test_'))throw Error('Stripe test key required');
 return {async createIntent({amountCents,idempotencyKey,manual=false}){
  if(!Number.isSafeInteger(amountCents)||amountCents<50||typeof idempotencyKey!=='string'||! /^[a-f0-9]{64}$/.test(idempotencyKey))throw Error('Invalid sandbox payment request');
  const response=await fetchImpl('https://api.stripe.com/v1/payment_intents',{method:'POST',headers:{Authorization:'Bearer '+secretKey,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':idempotencyKey},body:new URLSearchParams({amount:String(amountCents),currency:'usd',...(manual?{capture_method:'manual','payment_method_types[]':'card'}:{'automatic_payment_methods[enabled]':'true'})}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Stripe sandbox request failed: '+response.status);
  const result=await response.json();
  if(result.livemode!==false||result.amount!==amountCents||result.currency!=='usd'||typeof result.id!=='string'||!result.id.startsWith('pi_'))throw Error('Unexpected Stripe response');
  return {id:result.id,status:result.status,clientSecret:result.client_secret};
 }};
}
