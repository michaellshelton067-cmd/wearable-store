import {createHash,timingSafeEqual} from 'node:crypto';
import {isIP} from 'node:net';

export function ensure(condition){if(!condition)throw Error('Payment operation rejected');}
const hash=value=>createHash('sha256').update(value).digest();
const secret=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
export function paymentIdentity(env,headers,ip,permission,step=true){
 if(env.PAYMENT_ADMIN_IPS){
  const allowed=env.PAYMENT_ADMIN_IPS.split(',').map(s=>s.trim());
  ensure(allowed.every(a=>isIP(a))&&allowed.includes(ip?.replace(/^::ffff:/,'')));
 }
 const staff=JSON.parse(env.PAYMENT_STAFF||'[]');
 ensure(Array.isArray(staff)&&staff.length>0&&staff.length<=100);
 const ids=new Set(),digests=new Set();
 for(const user of staff){
  ensure(typeof user.id==='string'&&/^[a-zA-Z0-9_-]{1,48}$/.test(user.id)&&!ids.has(user.id)&&Array.isArray(user.grants));
  ids.add(user.id);
  for(const value of [user.digest,user.step]){
   ensure(secret(value)&&!digests.has(value));
   digests.add(value);
  }
 }
 const token=headers['x-payment-staff'],proof=headers['x-payment-proof'];
 ensure(secret(token));
 const actor=staff.find(a=>timingSafeEqual(hash(token),Buffer.from(a.digest,'hex')));
 ensure(actor?.grants.includes(permission));
 if(step)ensure(secret(proof)&&timingSafeEqual(hash(proof),Buffer.from(actor.step,'hex')));
 return actor.id;
}
export function audit(pool,actor,action,target,result){
 return pool.query('INSERT INTO wearable_draft.payment_staff_events(actor,action,target,result) VALUES($1,$2,$3,$4)',
  [actor,action,target,result]);
}
