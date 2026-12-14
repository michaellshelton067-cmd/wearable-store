import test from 'node:test';import assert from 'node:assert/strict';
import {validateRelease,releaseSwitch} from '../scripts/release-switch.mjs';
const image='sha256:'+'a'.repeat(64);
const config=()=>({services:Object.fromEntries(['admin','storefront','medusa','payload','redis'].map(n=>[n,{image,ports:n==='redis'?[]:[{host_ip:'127.0.0.1'}]}]))});
test('immutable release gate rejects public ports, mutable images and privileged workloads',()=>{
 assert.equal(validateRelease(config()),true);
 let c=config();c.services.admin.ports[0].host_ip='0.0.0.0';assert.throws(()=>validateRelease(c));
 c=config();c.services.medusa.image='latest';assert.throws(()=>validateRelease(c));
 c=config();c.services.admin.privileged=true;assert.throws(()=>validateRelease(c));
 c=config();c.services.redis.ports=[{host_ip:'127.0.0.1'}];assert.throws(()=>validateRelease(c));
});
test('release verification keeps healthy candidate or restores verified predecessor',async()=>{
 const applied=[];let probes=0;
 const r=await releaseSwitch({candidate:'new',previous:'old',apply:async x=>applied.push(x),healthy:async()=>++probes===2});
 assert.deepEqual(applied,['new','old']);assert.equal(r.rollback,true);
 const good=await releaseSwitch({candidate:'new',previous:'old',apply:async()=>{},healthy:async()=>true});assert.equal(good.rollback,false);
 await assert.rejects(releaseSwitch({candidate:'new',previous:'old',apply:async()=>{},healthy:async()=>false}),/Rollback health failed/);
});
