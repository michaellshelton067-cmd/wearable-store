import {customerLoginHandler} from '../../../../../src/customer-auth-http.mjs';
import {medusaCustomerIdentity} from '../../../../../src/medusa-customer-identity.mjs';
import {customerSessionRepository} from '../../../../../src/customer-session-repository.mjs';
import {customerLoginLimiter} from '../../../../../src/customer-login-limiter.mjs';
import pg from 'pg';
export const runtime='nodejs';
let handler;
export async function POST(request){
 if(process.env.CUSTOMER_AUTH_ENABLED!=='true')return Response.json({error:'Unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
 try{
 if(!handler){
 const {CUSTOMER_DATABASE_URL,MEDUSA_CUSTOMER_URL,MEDUSA_PUBLISHABLE_KEY,CUSTOMER_ALLOWED_ORIGIN}=process.env;
 if(!CUSTOMER_DATABASE_URL||!MEDUSA_CUSTOMER_URL||!MEDUSA_PUBLISHABLE_KEY||!CUSTOMER_ALLOWED_ORIGIN)throw Error('Missing configuration');
 const identityProvider=medusaCustomerIdentity({baseUrl:MEDUSA_CUSTOMER_URL,publishableKey:MEDUSA_PUBLISHABLE_KEY});
 const pool=new pg.Pool({connectionString:CUSTOMER_DATABASE_URL,max:5,connectionTimeoutMillis:5000});
 handler=customerLoginHandler({identityProvider,sessions:customerSessionRepository(pool),rateLimiter:customerLoginLimiter(pool),allowedOrigin:CUSTOMER_ALLOWED_ORIGIN,enabled:true});
 }
 return await handler(request);
 }catch{return Response.json({error:'Unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
