export function medusaCustomerIdentity({baseUrl,publishableKey,fetchImpl=fetch}){
 const base=new URL(baseUrl);
 if(base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1'].includes(base.hostname)))throw Error('Secure Medusa URL required');
 if(typeof publishableKey!=='string'||!publishableKey)throw Error('Publishable key required');
 if(base.username||base.password||base.search||base.hash||base.pathname!=='/')throw Error('Medusa origin required');
 const headers=token=>({Authorization:'Bearer '+token,'x-publishable-api-key':publishableKey});
 const options=()=>({redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
 return {
 async register({email,password}){
  const response=await fetchImpl(new URL('/auth/customer/emailpass/register',base),{
   ...options(),method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})
  });
  if(!response.ok)throw Error('Registration unavailable');
  const {token}=await response.json();
  if(typeof token!=='string'||!token)throw Error('Registration unavailable');
  const created=await fetchImpl(new URL('/store/customers',base),{
   ...options(),method:'POST',headers:{...headers(token),'Content-Type':'application/json'},body:JSON.stringify({email})
  });
  if(!created.ok)throw Error('Registration unavailable');
 },
 async orders({customerId,accessToken,includeId=false}){
  const url=new URL('/store/orders',base);
  url.searchParams.set('fields','id,display_id,customer_id,status,fulfillment_status,payment_status'+(includeId?',total,currency_code':''));
  url.searchParams.set('limit','50');
  const response=await fetchImpl(url,{...options(),headers:headers(accessToken)});
  if(!response.ok)throw Error('Orders unavailable');
  const {orders}=await response.json();
  if(!Array.isArray(orders)||orders.length>50)throw Error('Invalid orders');
  return orders.map(order=>{
   if(!customerId||order.customer_id!==customerId||!Number.isSafeInteger(order.display_id)||
      ![order.status,order.payment_status,order.fulfillment_status].every(s=>typeof s==='string'&&/^[a-z_]{1,48}$/.test(s)))
    throw Error('Order unavailable');
   return {...(includeId?{id:order.id,total:order.total,currency:order.currency_code}:{}),number:order.display_id,status:order.status,payment:order.payment_status,fulfillment:order.fulfillment_status};
  });
 },
 async verifyCredentials({email,password}){
  if(typeof email!=='string'||email.length>254||typeof password!=='string'||!password||password.length>1024)return null;
  const response=await fetchImpl(new URL('/auth/customer/emailpass',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password}),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)return null;
  const {token}=await response.json();
  if(typeof token!=='string'||!token)return null;
  const profile=await fetchImpl(new URL('/store/customers/me',base),{headers:{Authorization:'Bearer '+token,'x-publishable-api-key':publishableKey},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!profile.ok)return null;
  const {customer}=await profile.json();
  return typeof customer?.id==='string'&&customer.id?{verified:true,customerId:customer.id,accessToken:token}:null;
 }};
}
