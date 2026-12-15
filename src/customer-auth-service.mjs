import {newCustomerSession,authenticateCustomerSession,encryptProviderToken} from './customer-session.mjs';
import {customerSessionCookie} from './customer-session-repository.mjs';
import {customerOrderStatus} from './customer-order-access.mjs';
export async function loginCustomer(credentials,{identityProvider,sessions}){
 const identity=await identityProvider.verifyCredentials(credentials);
 if(!identity||identity.verified!==true||typeof identity.customerId!=='string')throw Error('Invalid credentials');
 const {token,record}=newCustomerSession({customerId:identity.customerId});
 record.encryptedProviderToken=encryptProviderToken(token,identity.customerId,identity.accessToken);
 await sessions.saveSession(record);
 return {setCookie:customerSessionCookie(token)};
}
export async function authenticatedOrderStatus({token,orderId},{sessions,orders}){
 const {customerId}=await authenticateCustomerSession({token},sessions);
 return customerOrderStatus({customerId,orderId},orders);
}
