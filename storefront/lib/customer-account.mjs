import 'server-only';
import {orderMode} from '../../src/order-payment.mjs';
import {manualEnabled,manualOffers,chooseManual} from '../../src/manual-methods.mjs';
import {cookies} from 'next/headers';
import pg from 'pg';
import {customerLoginHandler,customerLogout} from '../../src/customer-auth-http.mjs';
import {medusaCustomerIdentity} from '../../src/medusa-customer-identity.mjs';
import {customerSessionRepository} from '../../src/customer-session-repository.mjs';
import {customerLoginLimiter} from '../../src/customer-login-limiter.mjs';
import {readCustomerSession,decryptProviderToken} from '../../src/customer-session.mjs';

let services;
function accountServices(){
 if(services)return services;
 const {CUSTOMER_DATABASE_URL,MEDUSA_CUSTOMER_URL,MEDUSA_PUBLISHABLE_KEY,CUSTOMER_ALLOWED_ORIGIN}=process.env;
 if(!CUSTOMER_DATABASE_URL||!CUSTOMER_ALLOWED_ORIGIN)throw Error('Account configuration required');
 const origin=new URL(CUSTOMER_ALLOWED_ORIGIN);
 if(origin.origin!==CUSTOMER_ALLOWED_ORIGIN||
   !(origin.protocol==='https:'||(origin.protocol==='http:'&&['localhost','127.0.0.1'].includes(origin.hostname))))
  throw Error('Secure account origin required');
 const identityProvider=medusaCustomerIdentity({baseUrl:MEDUSA_CUSTOMER_URL,publishableKey:MEDUSA_PUBLISHABLE_KEY});
 const pool=new pg.Pool({connectionString:CUSTOMER_DATABASE_URL,max:5,connectionTimeoutMillis:5000,statement_timeout:5000});
 pool.on('error',()=>console.error('Customer session database unavailable'));
 services={pool,identityProvider,sessions:customerSessionRepository(pool),rateLimiter:customerLoginLimiter(pool),
  allowedOrigin:origin.origin,enabled:true,trustedProxyHops:Number(process.env.CUSTOMER_TRUSTED_PROXY_HOPS||0)};
 return services;
}

const cookieToken=async()=> (await cookies()).get('__Host-customer_session')?.value;
const unavailable=()=>Response.json({error:'Unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});

export async function sandboxQuoteAccess(request){
 if(process.env.CUSTOMER_AUTH_ENABLED!=='true')return 503;
 const {sessions,allowedOrigin,rateLimiter}=accountServices();
 if(request.headers.get('origin')!==allowedOrigin)return 403;
 try{
  const record=await readCustomerSession({token:await cookieToken()},sessions);
  return await rateLimiter.allow('sandbox-quote:'+record.customerId)?200:429;
 }catch(error){
  return error.message==='Authentication required'?401:503;
 }
}

export async function accountAction(action,request){
 if(process.env.CUSTOMER_AUTH_ENABLED!=='true')return unavailable();
 try{
  const config=accountServices();
  if(action==='logout')return await customerLogout(request,config,await cookieToken());
  return await customerLoginHandler({...config,register:action==='register'})(request);
 }catch{return unavailable();}
}

export async function accountState(includeOrders=false){
 if(process.env.CUSTOMER_AUTH_ENABLED!=='true')return {state:'disabled'};
 try{
  const {sessions,identityProvider}=accountServices();
  const token=await cookieToken();
  if(!token)return {state:'guest'};
  const record=await readCustomerSession({token},sessions);
  if(!includeOrders)return {state:'signed-in'};
  const accessToken=decryptProviderToken(token,record);
  const includeId=manualEnabled(process.env);
  const orders=await identityProvider.orders({accessToken,customerId:record.customerId,includeId});
  let offers=[];
  if(includeId)try{offers=await manualOffers(sandboxPool(),record.customerId,orders);}catch{offers=null;}
  if(offers?.length&&orderMode(process.env)){
   const {rows}=await sandboxPool().query(`SELECT order_number,recovery_status,state,
     expires_at<=now() AS expired,access_until>now() AS active
     FROM sandbox_payments WHERE customer_id=$1 AND medusa_order_id=ANY($2::text[])`,
    [record.customerId,orders.map(o=>o.id)]);
   for(const offer of offers){
    const row=rows.find(r=>Number(r.order_number)===offer.number);
    if(row&&['pending','quoted'].includes(row.state))offer.recovery=row;
   }
  }
  return {state:'signed-in',orders,offers,online:orderMode(process.env)};
 }catch(error){
  return {state:error.message==='Authentication required'?'guest':'unavailable'};
 }
}

export function sandboxPool(){return accountServices().pool;}
export async function paymentCustomer(request,scope='payment'){
 const {sessions,allowedOrigin,rateLimiter}=accountServices();
 if(request.headers.get('origin')!==allowedOrigin)throw Error('Invalid origin');
 const {customerId}=await readCustomerSession({token:await cookieToken()},sessions);
 if(!customerId||!await rateLimiter.allow(scope+':'+customerId))throw Error('Unavailable');
 return {customerId,origin:allowedOrigin};
}

export async function manualOrderChoice(request,number,method,revision){
 if(!manualEnabled(process.env))throw Error('Disabled');
 const {customerId}=await paymentCustomer(request);
 const order=await ownedOrder(customerId,number);
 return chooseManual(sandboxPool(),customerId,order,method,revision);
}

export async function ownedOrder(customerId,number){
 const {sessions,identityProvider}=accountServices();
 const token=await cookieToken();
 const record=await readCustomerSession({token},sessions);
 if(customerId!==record.customerId)throw Error('Invalid session');
 const orders=await identityProvider.orders({accessToken:decryptProviderToken(token,record),customerId,includeId:true});
 const matches=orders.filter(order=>order.number===number);
 if(matches.length!==1)throw Error('Order unavailable');
 return matches[0];
}

export async function cartSession(){
 if(process.env.CUSTOMER_AUTH_ENABLED!=='true')throw Error('Authentication required');
 const {pool,sessions}=accountServices();
 const token=await cookieToken();
 const record=await readCustomerSession({token},sessions);
 return {pool,session:{customerId:record.customerId,accessToken:decryptProviderToken(token,record)}};
}
