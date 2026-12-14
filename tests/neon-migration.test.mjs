import test from 'node:test';
import assert from 'node:assert/strict';
import {validateTarget} from '../scripts/migrate-neon.mjs';
test('Neon migration requires direct TLS-verified destination and intended database',()=>{
 assert.match(validateTarget('postgresql://u:p@ep-example.us-east-2.aws.neon.tech/wearable_catalog?sslmode=verify-full'),/wearable_catalog/);
 for(const url of ['postgresql://u:p@ep-example-pooler.us-east-2.aws.neon.tech/wearable_catalog?sslmode=verify-full','postgresql://u:p@ep-example.us-east-2.aws.neon.tech/wearable_catalog?sslmode=disable','postgresql://u:p@localhost/wearable_catalog?sslmode=verify-full','postgresql://u:p@ep-example.us-east-2.aws.neon.tech/postgres?sslmode=verify-full'])assert.throws(()=>validateTarget(url));
});
