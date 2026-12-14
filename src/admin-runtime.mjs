import {randomBytes,timingSafeEqual} from 'node:crypto';

export function adminRuntime(env=process.env){
 const mode=env.ADMIN_MODE||'local';
 if(!['local','railway-private','contabo-private'].includes(mode))throw Error('Invalid ADMIN_MODE');
 const privateMode=mode!=='local';
 const port=Number(privateMode?(env.PORT||4174):(env.ADMIN_PORT||4174));
 if(!Number.isInteger(port)||port<0||port>65535||(privateMode&&port===0))throw Error('Invalid admin port');
 if(!privateMode)return {privateMode,port,bind:'127.0.0.1',token:randomBytes(32).toString('hex'),hostFor:p=>'127.0.0.1:'+p};
 if(env.DRAFT_STORAGE!=='postgres'||!env.DATABASE_URL)throw Error('Private deployment requires PostgreSQL storage');
 if(env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN)throw Error('Public networking is disabled for this private administration service');
 const host=mode==='contabo-private'?'draft-admin.wearable.internal':env.RAILWAY_PRIVATE_DOMAIN;
 if(mode==='railway-private'&&(typeof host!=='string'||!/^([a-z0-9-]+\.)+railway\.internal$/i.test(host)))throw Error('Railway private hostname required');
 const token=env.ADMIN_ACCESS_TOKEN;
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('Configure a random 32-byte ADMIN_ACCESS_TOKEN in private environment variables');
 return {privateMode,port,bind:'::',token,hostFor:p=>host.toLowerCase()+':'+p,localHostFor:mode==='contabo-private'?p=>'127.0.0.1:'+p:undefined};
}
export function isAuthorized(header,token){
 if(typeof header!=='string')return false;
 const a=Buffer.from(header), b=Buffer.from('Bearer '+token);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function isAllowedRequest(headers,host){
 return typeof headers.host==='string'&&headers.host.toLowerCase()===host&&(!headers.origin||headers.origin==='http://'+host);
}
