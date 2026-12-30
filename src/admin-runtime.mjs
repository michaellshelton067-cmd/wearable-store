import {randomBytes,timingSafeEqual} from 'node:crypto';

export function adminRuntime(env=process.env){
 const mode=env.ADMIN_MODE||'local';
 if(!['local','railway-private'].includes(mode))throw Error('Invalid ADMIN_MODE');
 const privateMode=mode==='railway-private';
 const port=Number(privateMode?(env.PORT||4174):(env.ADMIN_PORT||4174));
 if(!Number.isInteger(port)||port<0||port>65535||(privateMode&&port===0))throw Error('Invalid admin port');
 const readerToken=env.ADMIN_READER_TOKEN;
 if(readerToken!==undefined&&(!/^[a-f0-9]{64}$/.test(readerToken)||readerToken===env.ADMIN_ACCESS_TOKEN))
  throw Error('Configure a separate random 32-byte ADMIN_READER_TOKEN or omit it');
 if(!privateMode)return {privateMode,port,bind:'127.0.0.1',token:randomBytes(32).toString('hex'),readerToken,hostFor:p=>'127.0.0.1:'+p};
 if(env.DRAFT_STORAGE!=='postgres'||!env.DATABASE_URL)throw Error('Private deployment requires PostgreSQL storage');
 if(env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN)throw Error('Public networking is disabled for this private administration service');
 const host=env.RAILWAY_PRIVATE_DOMAIN;
 if(typeof host!=='string'||!/^([a-z0-9-]+\.)+railway\.internal$/i.test(host))throw Error('Railway private hostname required');
 const token=env.ADMIN_ACCESS_TOKEN;
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('Configure a random 32-byte ADMIN_ACCESS_TOKEN in Railway variables');
 return {privateMode,port,bind:'::',token,readerToken,hostFor:p=>host.toLowerCase()+':'+p};
}
export function adminRole(header,runtime){
 if(isAuthorized(header,runtime.token))return 'editor';
 if(runtime.readerToken&&isAuthorized(header,runtime.readerToken))return 'reader';
 return null;
}
export function canAccess(role,method,path){
 if(role==='editor')return true;
 if(role!=='reader'||path.startsWith('/api/admin/customers'))return false;
 return method==='GET'||(method==='POST'&&['/api/admin/contribution','/api/admin/payments/transactions/search'].includes(path));
}
export function isAuthorized(header,token){
 if(typeof header!=='string')return false;
 const a=Buffer.from(header), b=Buffer.from('Bearer '+token);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export function isAllowedRequest(headers,host){
 return typeof headers.host==='string'&&headers.host.toLowerCase()===host&&
  (!headers.origin||headers.origin==='http://'+host||headers.origin==='https://'+host);
}
