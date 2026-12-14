import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalog} from '../src/commerce.mjs';
const sql=readFileSync(new URL('../db/medusa-reconciliation.sql',import.meta.url),'utf8');
test('reconciliation pairs match all canonical variants exactly',()=>{
 const actual=[...sql.matchAll(/\('draft-or5-([a-z-]+)','(OR5-[A-Z0-9-]+)'\)/g)].map(m=>m[1]+':'+m[2]).sort();
 const expected=catalog.map(v=>v.id+':'+v.sku).sort();
 assert.equal(actual.length,48);assert.deepEqual(actual,expected);assert.equal(new Set(actual).size,48);
});
