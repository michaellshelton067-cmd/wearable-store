export function medusaCustomerIdentity({baseUrl,publishableKey,fetchImpl=fetch}){
 const base=new URL(baseUrl);
 if(base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1'].includes(base.hostname)))throw Error('Secure Medusa URL required');
 if(typeof publishableKey!=='string'||!publishableKey)throw Error('Publishable key required');
 return {async verifyCredentials({email,password}){
  if(typeof email!=='string'||email.length>254||typeof password!=='string'||!password||password.length>1024)return null;
  const response=await fetchImpl(new URL('/auth/customer/emailpass',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password}),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)return null;
  const {token}=await response.json();
  if(typeof token!=='string'||!token)return null;
  const profile=await fetchImpl(new URL('/store/customers/me',base),{headers:{Authorization:'Bearer '+token,'x-publishable-api-key':publishableKey},redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!profile.ok)return null;
  const {customer}=await profile.json();
  return typeof customer?.id==='string'&&customer.id?{verified:true,customerId:customer.id}:null;
 }};
}
