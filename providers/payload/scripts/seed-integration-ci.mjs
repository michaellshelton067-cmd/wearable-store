import {getPayload} from 'payload';
import config from '../payload.config.ts';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const db=new URL(process.env.DATABASE_URL||'');
if(process.env.CI!=='true'||process.env.STACK_CI_TEST!=='true'||db.hostname!=='127.0.0.1'||db.username!=='ci'||db.pathname!=='/wearable_payload'||process.env.RAILWAY_ENVIRONMENT_ID)throw Error('Disposable CI database required');
const payload=await getPayload({config});
try{
 const apiKey=randomBytes(32).toString('hex');
 const reader=await payload.create({collection:'readers',data:{email:'fixture@example.invalid',enableAPIKey:true,apiKey},overrideAccess:true});
 assert.ok(reader.id,'Missing fixture reader');
 await payload.create({collection:'seo-pages',data:{pageId:'gold',title:'Integration fixture title',description:'Integration fixture description',keyword:'',reviewNote:'Integration fixture review'},overrideAccess:true});
 writeFileSync('/tmp/wearable-ci-payload-key',apiKey,{mode:0o600});
}finally{await payload.destroy();}
