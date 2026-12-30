import {readFile} from 'node:fs/promises';
import {Pool} from 'pg';
import {initializeDraftSchema} from '../src/postgres-drafts.mjs';

if(process.argv.length!==3||process.argv[2]!=='--apply')throw Error('This command requires the explicit --apply flag');
if(process.env.DRAFT_SCHEMA_MIGRATION_APPROVED!=='true')throw Error('Set DRAFT_SCHEMA_MIGRATION_APPROVED=true after reviewing the target database');
if(!process.env.MIGRATION_DATABASE_URL)throw Error('MIGRATION_DATABASE_URL is required; runtime DATABASE_URL is not accepted');
const pool=new Pool({connectionString:process.env.MIGRATION_DATABASE_URL,max:1,connectionTimeoutMillis:10000,statement_timeout:30000});
try{
 await initializeDraftSchema(pool);
 const rls=await readFile(new URL('../db/002-security-rls.sql',import.meta.url),'utf8');
 await pool.query(rls);
 console.log('Draft schema and RLS migration applied. Verify production startup using the runtime database role.');
}finally{await pool.end();}
