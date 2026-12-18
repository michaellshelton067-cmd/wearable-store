import test from 'node:test';
import assert from 'node:assert/strict';
import {adminRuntime,adminRole,canAccess,isAllowedRequest,isAuthorized} from '../src/admin-runtime.mjs';
const fixture={ADMIN_MODE:'railway-private',DRAFT_STORAGE:'postgres',DATABASE_URL:'postgres://test:test@db.railway.internal/test',RAILWAY_PRIVATE_DOMAIN:'draft-admin.railway.internal',ADMIN_ACCESS_TOKEN:'a'.repeat(64),PORT:'8080'};
test('optional reader credentials are distinct and reject writes by default',()=>{
 for(const ADMIN_READER_TOKEN of ['',fixture.ADMIN_ACCESS_TOKEN,'short'])
  assert.throws(()=>adminRuntime({...fixture,ADMIN_READER_TOKEN}));
 const token='b'.repeat(64);
 assert.equal(adminRole('Bearer '+token,adminRuntime(fixture)),null);
 const runtime=adminRuntime({...fixture,ADMIN_READER_TOKEN:token});
 assert.equal(adminRole('Bearer '+token,runtime),'reader');
 assert.equal(adminRole('Bearer '+fixture.ADMIN_ACCESS_TOKEN,runtime),'editor');
 assert.equal(canAccess('reader','GET','/api/admin/catalog'),true);
 assert.equal(canAccess('reader','POST','/api/admin/contribution'),true);
 for(const method of ['POST','PATCH','PUT','DELETE'])assert.equal(canAccess('reader',method,'/api/admin/variants'),false);
 assert.equal(canAccess(null,'GET','/api/admin/orders'),false);
});
test('local default stays loopback and uses a fresh token',()=>{const a=adminRuntime({ADMIN_PORT:'0'});assert.equal(a.bind,'127.0.0.1');assert.equal(a.port,0);assert.notEqual(a.token,adminRuntime({}).token);});
test('private cloud refuses public domains, missing database or invalid token',()=>{for(const patch of [{RAILWAY_PUBLIC_DOMAIN:'public.example'},{RAILWAY_TCP_PROXY_DOMAIN:'proxy.example'},{ADMIN_ACCESS_TOKEN:'bad'},{DATABASE_URL:''},{RAILWAY_PRIVATE_DOMAIN:'external.example'},{DRAFT_STORAGE:'sqlite'},{PORT:'0'}])assert.throws(()=>adminRuntime({...fixture,...patch}));});
test('private runtime enforces expected host and bearer token',()=>{const r=adminRuntime(fixture),h=r.hostFor(r.port);assert.equal(r.bind,'::');assert.equal(h,'draft-admin.railway.internal:8080');assert.equal(isAllowedRequest({host:h,origin:'http://'+h},h),true);assert.equal(isAllowedRequest({host:'external.example'},h),false);assert.equal(isAllowedRequest({host:h,origin:'https://evil.example'},h),false);assert.equal(isAuthorized('Bearer '+r.token,r.token),true);assert.equal(isAuthorized('Bearer wrong',r.token),false);});
