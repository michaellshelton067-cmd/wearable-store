import pg from 'pg';
import {readFile} from 'node:fs/promises';
if(process.env.CI!=='true'||process.env.STACK_CI_TEST!=='true'||process.env.RAILWAY_ENVIRONMENT_ID)throw Error('Disposable CI only');
const url=new URL(process.env.CUSTOMER_DATABASE_URL);
if(!['localhost','127.0.0.1'].includes(url.hostname))throw Error('Local disposable database required');
const pool=new pg.Pool({connectionString:url.toString()});
try{const client=await pool.connect();try{await client.query('BEGIN');for(const name of ['customer-sessions.sql','customer-carts.sql','customer-login-limits.sql','provider-payments.sql'])await client.query(await readFile(new URL('../db/'+name,import.meta.url),'utf8'));await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}finally{await pool.end();}
