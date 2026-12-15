import test from 'node:test';
import assert from 'node:assert/strict';
import {brandProfile} from '../lib/brand.mjs';
test('brand profile is explicitly selectable',()=>assert.equal(brandProfile('ouraDemo').name,'Oura — concept preview'));
test('unknown and inherited names fall back',()=>{for(const key of ['unknown','constructor','__proto__'])assert.equal(brandProfile(key).name,'Ring Edit');});
