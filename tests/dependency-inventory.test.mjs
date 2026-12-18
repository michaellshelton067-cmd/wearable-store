import test from 'node:test';
import assert from 'node:assert/strict';
import {inventory} from '../scripts/dependency-inventory.mjs';

test('inventory identifies nested packages and flags missing licenses without copying registry URLs',()=>{
 const result=inventory({
  'node_modules/x/node_modules/@scope/y':{version:'1.0.0',resolved:'private-registry',dev:true},
  'node_modules/x':{version:'1.2.3',license:'MIT'}
 });
 assert.equal(result.count,2);
 assert.equal(result.missingLicense,1);
 assert.equal(result.entries[1].name,'@scope/y');
 assert.equal(result.entries[1].scope,'development');
 assert.ok(!JSON.stringify(result).includes('private-registry'));
 assert.throws(()=>inventory({}));
});
