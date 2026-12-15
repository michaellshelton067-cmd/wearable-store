export function customerSessionRepository(pool){
 return {
 async saveSession(record){await pool.query('INSERT INTO customer_sessions(token_hash,customer_id,expires_at,encrypted_provider_token) VALUES($1,$2,$3,$4)',[record.tokenHash,record.customerId,new Date(record.expiresAt),record.encryptedProviderToken??null]);},
 async findSession(hash){const row=(await pool.query('SELECT token_hash,customer_id,expires_at,revoked_at,encrypted_provider_token FROM customer_sessions WHERE token_hash=$1',[hash])).rows[0];return row?{tokenHash:row.token_hash,customerId:row.customer_id,expiresAt:new Date(row.expires_at).getTime(),revokedAt:row.revoked_at,encryptedProviderToken:row.encrypted_provider_token}:null;},
 async revokeSession(hash){await pool.query('UPDATE customer_sessions SET revoked_at=now(),encrypted_provider_token=NULL WHERE token_hash=$1 AND revoked_at IS NULL',[hash]);}
 };
}
export function customerSessionCookie(token){
 if(typeof token!=='string'||! /^[a-f0-9]{64}$/.test(token))throw Error('Invalid session token');
 return '__Host-customer_session='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=86400';
}
export function clearCustomerSessionCookie(){return '__Host-customer_session=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';}
