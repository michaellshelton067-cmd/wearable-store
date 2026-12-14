import {readFileSync,statSync} from 'node:fs';
import {verifyDraftSnapshot} from '../src/advanced-operations.mjs';
const path=process.argv[2];
if(!path||process.argv.length!==3){console.error('Usage: node scripts/verify-draft-snapshot.mjs snapshot.json');process.exit(1);}
try{
 if(!statSync(path).isFile()||statSync(path).size>5*1024*1024)throw Error('Invalid snapshot size');
 const verified=verifyDraftSnapshot(JSON.parse(readFileSync(path,'utf8')));
 console.log(JSON.stringify(verified));
}catch{console.error('Snapshot validation failed. No database writes performed.');process.exitCode=1;}
