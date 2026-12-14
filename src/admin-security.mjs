import {isAuthorized} from './admin-runtime.mjs';
const allowed=new Set(['GET /api/admin/workspace','GET /api/admin/operations','GET /api/admin/inventory','GET /api/admin/orders','GET /api/admin/business-readiness','GET /api/admin/access']);
export function accessRole(header,ownerToken,viewerToken){
 if(isAuthorized(header,ownerToken))return 'owner';
 if(typeof viewerToken==='string'&&/^[a-f0-9]{64}$/.test(viewerToken)&&viewerToken!==ownerToken&&isAuthorized(header,viewerToken))return 'viewer';
 return null;
}
export function permits(role,method,path){return role==='owner'||role==='viewer'&&allowed.has(method+' '+path);}
export function createRequestMonitor({now=Date.now,maxEvents=100}={}){
 const events=[],counts=new Map();const started=now();
 return {
 record({method,path,status,duration_ms}){
 const route=/^\/api\/admin\/(variants|editorial)\//.test(path)?path.split('/').slice(0,4).join('/')+'/:id':allowed.has(method+' '+path)?path:path.startsWith('/api/admin/')?'/api/admin/other':'/other';
 const key=method+' '+route+' '+status;counts.set(key,(counts.get(key)||0)+1);
 events.push({route,method,status,duration_ms:Math.max(0,Math.round(duration_ms)),at:new Date(now()).toISOString()});if(events.length>maxEvents)events.shift();
 },
 report(){return {mode:'process-local',uptime_seconds:Math.floor((now()-started)/1000),requests:[...counts.values()].reduce((a,b)=>a+b,0),recent:events.slice(),persistent:false};}
 };
}
