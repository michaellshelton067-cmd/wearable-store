import {createHash} from 'node:crypto';
export function customerLoginLimiter(pool){
 return {async allow(identity){
  if(typeof identity!=='string'||!identity.trim()||identity.length>254)return false;
  const key=createHash('sha256').update(identity.trim().toLowerCase()).digest('hex');
  const result=await pool.query(`INSERT INTO customer_login_limits(bucket_key,window_start,attempts) VALUES($1,now(),1)
  ON CONFLICT(bucket_key) DO UPDATE SET attempts=CASE WHEN customer_login_limits.window_start<=now()-interval '15 minutes' THEN 1 ELSE LEAST(customer_login_limits.attempts+1,1000000) END,window_start=CASE WHEN customer_login_limits.window_start<=now()-interval '15 minutes' THEN now() ELSE customer_login_limits.window_start END RETURNING attempts`,[key]);
  return result.rows[0].attempts<=5;
 }};
}
