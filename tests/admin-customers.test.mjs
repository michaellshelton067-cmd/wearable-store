import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeProfile} from '../src/admin-customers.mjs';
import {canAccess} from '../src/admin-runtime.mjs';

test('manual identities permit name-only profiles without opt-in or login fields',()=>{
 assert.deepEqual(normalizeProfile({name:' Taylor '}),{name:'Taylor',email:null,phone:null,tags:[],note:''});
 assert.deepEqual(normalizeProfile({email:' Example@Example.Invalid ',phone:'+1 (202) 555-0100',tags:['Test','test']}),
  {name:'',email:'example@example.invalid',phone:'+12025550100',tags:['test'],note:''});
 for(const data of [{},{email:'invalid'},{phone:'123'},{name:'x',tags:['a,b']},{name:'x',emailSubscribed:true},{name:'x',password:'none'},{name:'x',note:'x'.repeat(2001)}])
  assert.throws(()=>normalizeProfile(data),e=>e.status===422);
});
test('customer permissions deny readers across list and detail methods',()=>{
 for(const path of ['/api/admin/customers','/api/admin/customers/search','/api/admin/customers/id'])
  for(const method of ['GET','POST','PATCH'])assert.equal(canAccess('reader',method,path),false);
});
