import pg from 'pg';
import {fixtureReport} from './product-identity.mjs';
import {backfill} from '../src/product-backfill.mjs';

const database='wearable_product_ci';
const apply=process.argv[2]==='--apply-copy';
if (process.env.STACK_CI_TEST!=='true' || process.env.RAILWAY_ENVIRONMENT_ID)
  throw Error('Disposable copy required');
const client=new pg.Client({database,host:'127.0.0.1',user:'ci'});
await client.connect();
try {
  await client.query('BEGIN');
  const report=await fixtureReport(database,'wearable_editorial_ci');
  const counts=await backfill(client,report);
  await client.query(apply?'COMMIT':'ROLLBACK');
  console.log({applied:apply,counts});
} finally { await client.end(); }
