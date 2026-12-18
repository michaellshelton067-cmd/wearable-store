import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

assert.equal(process.env.STACK_CI_TEST,'true');
assert.equal(process.env.PGHOST,'127.0.0.1');
assert.equal(process.env.PGUSER,'ci');
assert.ok(!process.env.RAILWAY_ENVIRONMENT_ID);
const run=(tool,args)=>execFileSync(tool,args,{timeout:120000,maxBuffer:128*1024*1024});
const common=['--no-owner','--no-privileges'];
function checksum(name){
  const data=run('pg_dump',[...common,'--data-only',name]).toString().split('\n')
    .filter(line=>!line.startsWith('\\restrict ')&&!line.startsWith('\\unrestrict ')).join('\n');
  return createHash('sha256').update(data).digest('hex');
}
for(const db of ['wearable_product_ci','wearable_payload','wearable_medusa']){
  const directory=mkdtempSync(join(tmpdir(),'product-restore-'));
  const file=join(directory,'local.dump');
  const target='wearable_restore_'+randomBytes(8).toString('hex');
  let created=false;
  try{
    run('pg_dump',['-Fc','-f',file,db]);
    run('createdb',[target]);created=true;
    run('pg_restore',[...common,'--exit-on-error','-d',target,file]);
    assert.equal(checksum(target),checksum(db),db+' mismatch');
    console.log('Full data checksum verified for '+db);
  }finally{
    if(created)run('dropdb',[target]);
    rmSync(file,{force:true});
    rmSync(directory,{recursive:true});
  }
}
