import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {fixtureReport} from '../scripts/product-identity.mjs';
import {backfill} from '../src/product-backfill.mjs';

test('private copy dry run, repeat, conflict and restore',async()=>{
  assert.equal(process.env.STACK_CI_TEST,'true');
  const database='wearable_product_ci';
  const report = await fixtureReport(database,'wearable_editorial_ci');
  const client = new pg.Client({host:'127.0.0.1',user:'ci',database});
  const snapshot = async()=>{
    const result = [];
    for (const table of ['variants','editorial','product_identity','variant_identity','editorial_identity']) {
      const name = 'wearable_draft.'+table;
      if (!(await client.query('SELECT to_regclass($1) AS id',[name])).rows[0].id) continue;
      result.push((await client.query(`SELECT count(*), sum(version_field) AS revisions,
        md5(string_agg(body,'' ORDER BY body)) AS checksum FROM
        (SELECT row_to_json(t)::text body,${['variants','editorial'].includes(table)?'revision':'version'} version_field FROM ${name} t) s`)).rows[0]);
    }
    return result;
  };
  await client.connect();
  try {
    const before = await snapshot();
    await client.query('BEGIN');
    const plan = await backfill(client,report);
    await client.query('ROLLBACK');
    assert.deepEqual(await snapshot(),before);
    await client.query('BEGIN');
    assert.deepEqual(await backfill(client,report),plan);
    const after = await snapshot();
    assert.deepEqual(after.slice(0,2),before.slice(0,2));
    assert.ok(Number(after[2].count)>=6);
    assert.ok(Number(after[3].count)>=48);
    assert.equal(Number(after[4].count),6);
    assert.deepEqual(Object.values(await backfill(client,report)),[0,0,0]);
    assert.deepEqual(await snapshot(),after);
    report.rows[0].variantId+='-conflict';
    await assert.rejects(backfill(client,report),/Conflicting/);
    await client.query('ROLLBACK');
    assert.deepEqual(await snapshot(),before);
  } finally { await client.end(); }
});
