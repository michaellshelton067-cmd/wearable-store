import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

export async function verifyBrand(cms, store) {
 const brandURL=cms+'/api/globals/brand-settings';
 assert.ok([401,403].includes((await fetch(brandURL)).status));
 const readerKey=readFileSync(join(tmpdir(),'wearable-ci-payload-key'),'utf8');
 const denied=await fetch(brandURL,{method:'POST',headers:{Authorization:'readers API-Key '+readerKey,'Content-Type':'application/json'},body:JSON.stringify({headline:'Unauthorized'})});
 assert.ok([401,403].includes(denied.status));
 const home=await (await fetch(store+'/')).text();
 for(const value of ['>Fixture Store<','>Fixture headline<','>Fixture brand description<','--brand-accent:#123456','--brand-background:#fedcba'])assert.ok(home.includes(value),value);
 assert.ok(!home.includes(readerKey));

}
