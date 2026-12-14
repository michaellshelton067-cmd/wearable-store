import {createHmac,timingSafeEqual} from 'node:crypto';
export function verifyStripeSandboxEvent({rawBody,signature,secret,now=Date.now()}){
 if(typeof rawBody!=='string'||Buffer.byteLength(rawBody)>1048576||typeof signature!=='string'||typeof secret!=='string'||!secret.startsWith('whsec_'))throw Error('Invalid webhook input');
 const parts=signature.split(',').map(p=>p.trim().split('='));
 const timestamps=parts.filter(p=>p[0]==='t');
 if(timestamps.length!==1||!/^\d+$/.test(timestamps[0][1]))throw Error('Invalid timestamp');
 const timestamp=Number(timestamps[0][1]);
 if(!Number.isSafeInteger(timestamp)||Math.abs(now/1000-timestamp)>300)throw Error('Expired webhook');
 const expected=createHmac('sha256',secret).update(timestamp+'.'+rawBody).digest();
 if(!parts.some(([k,v])=>k==='v1'&&/^[a-f0-9]{64}$/i.test(v)&&timingSafeEqual(expected,Buffer.from(v,'hex'))))throw Error('Invalid signature');
 const event=JSON.parse(rawBody);
 if(event.livemode!==false||typeof event.id!=='string'||!event.id.startsWith('evt_')||typeof event.type!=='string')throw Error('Invalid sandbox event');
 return event;
}
