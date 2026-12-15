import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
const digest=token=>createHash('sha256').update(token).digest('hex');
export function newCustomerSession({customerId,now=Date.now()}){
 if(typeof customerId!=='string'||!customerId.trim()||customerId.length>128||!Number.isSafeInteger(now))throw Error('Invalid session');
 const token=randomBytes(32).toString('hex');
 return {token,record:{customerId,tokenHash:digest(token),expiresAt:now+86400000}};
}
export async function readCustomerSession({token,now=Date.now()},repository){
 if(typeof token!=='string'||! /^[a-f0-9]{64}$/.test(token)||!Number.isSafeInteger(now))throw Error('Authentication required');
 const tokenHash=digest(token),record=await repository.findSession(tokenHash);
 if(!record||record.tokenHash!==tokenHash||record.revokedAt!=null||!Number.isSafeInteger(record.expiresAt)||record.expiresAt<=now||typeof record.customerId!=='string'||!record.customerId.trim())throw Error('Authentication required');
 return record;
}
export async function authenticateCustomerSession(input,repository){
 const {customerId}=await readCustomerSession(input,repository);
 return {customerId};
}

// Only the opaque cookie carries the key. A database snapshot cannot replay Medusa credentials.
export function encryptProviderToken(token,customerId,accessToken){
 if(typeof accessToken!=='string'||!accessToken||accessToken.length>16384)throw Error('Invalid provider token');
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',Buffer.from(token,'hex'),iv);
 cipher.setAAD(Buffer.from(customerId));
 const body=Buffer.concat([cipher.update(accessToken,'utf8'),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),body]);
}
export function decryptProviderToken(token,{customerId,encryptedProviderToken:bytes}){
 if(!Buffer.isBuffer(bytes)||bytes.length<=28)throw Error('Authentication required');
 const decipher=createDecipheriv('aes-256-gcm',Buffer.from(token,'hex'),bytes.subarray(0,12));
 decipher.setAAD(Buffer.from(customerId));
 decipher.setAuthTag(bytes.subarray(12,28));
 return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8');
}
export async function revokeCustomerSession(token,repository){
 if(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token))await repository.revokeSession(digest(token));
}
