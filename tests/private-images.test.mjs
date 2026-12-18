import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
for(const service of ['medusa','payload','admin','storefront']){
 test(service+' private image uses Node 22 and excludes build defaults from runtime',()=>{
  const file=readFileSync(new URL('../deploy/private-host/Dockerfile.'+service,import.meta.url),'utf8');
  assert.match(file,/^FROM node:22\.23\.5-bookworm-slim/m);
  assert.doesNotMatch(file,/^ENV .*?(DATABASE_URL|SECRET|REDIS_URL)/m);
  assert.match(file,/^USER node$/m);
 });
}
