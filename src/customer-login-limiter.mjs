import {createHash} from 'node:crypto';
export function customerLoginLimiter(pool){
 async function consume(namespace,identity,limit){
  const key=createHash('sha256').update(namespace+':'+identity).digest('hex');
  const result=await pool.query(`INSERT INTO customer_login_limits(bucket_key,window_start,attempts) VALUES($1,now(),1)
   ON CONFLICT(bucket_key) DO UPDATE SET
    attempts=CASE WHEN customer_login_limits.window_start<=now()-interval '15 minutes'
      THEN 1 ELSE LEAST(customer_login_limits.attempts+1,1000000) END,
    window_start=CASE WHEN customer_login_limits.window_start<=now()-interval '15 minutes'
      THEN now() ELSE customer_login_limits.window_start END
   RETURNING attempts`,[key]);
  return result.rows[0].attempts<=limit;
 }
 return {async allow(identity,ip){
  if(typeof identity!=='string'||!identity.trim()||identity.length>254)return false;
  const emailAllowed=await consume('email',identity.trim().toLowerCase(),5);
  const ipAllowed=ip?await consume('ip',ip,30):true;
  return emailAllowed&&ipAllowed;
 }};
}
