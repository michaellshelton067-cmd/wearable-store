import {randomBytes,createHash} from 'node:crypto';
const digest=token=>createHash('sha256').update(token).digest('hex');
export function newCustomerSession({customerId,now=Date.now()}){
 if(typeof customerId!=='string'||!customerId.trim()||customerId.length>128||!Number.isSafeInteger(now))throw Error('Invalid session');
 const token=randomBytes(32).toString('hex');
 return {token,record:{customerId,tokenHash:digest(token),expiresAt:now+86400000}};
}
export async function authenticateCustomerSession({token,now=Date.now()},repository){
 if(typeof token!=='string'||! /^[a-f0-9]{64}$/.test(token)||!Number.isSafeInteger(now))throw Error('Authentication required');
 const tokenHash=digest(token),record=await repository.findSession(tokenHash);
 if(!record||record.tokenHash!==tokenHash||record.revokedAt!=null||!Number.isSafeInteger(record.expiresAt)||record.expiresAt<=now||typeof record.customerId!=='string'||!record.customerId.trim())throw Error('Authentication required');
 return {customerId:record.customerId};
}
