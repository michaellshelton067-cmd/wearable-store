import {randomUUID} from 'node:crypto';
import {customerReview,supplierDraft,purchaseOrderDraft} from './business-workflows.mjs';
const types=new Set(['customer','supplier','purchase']);
const ref=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
const transitions={draft:['reviewed','canceled'],reviewed:['approved_internal','canceled'],approved_internal:['canceled'],canceled:[]};
export const businessSchema=`
CREATE TABLE IF NOT EXISTS wearable_draft.business_records (
 kind text NOT NULL CHECK(kind IN ('customer','supplier','purchase')),
 reference text NOT NULL, payload jsonb NOT NULL,
 state text NOT NULL CHECK(state IN ('draft','reviewed','approved_internal','canceled')),
 revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(kind,reference)
);
CREATE TABLE IF NOT EXISTS wearable_draft.business_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, kind text NOT NULL, reference text NOT NULL,
 action text NOT NULL CHECK(action IN ('created','transitioned')),
 revision integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(kind,reference) REFERENCES wearable_draft.business_records(kind,reference)
);`;
export function recordDraft(kind,input){
 if(!types.has(kind))throw Error('Invalid record kind');
 const payload=kind==='customer'?customerReview(input):kind==='supplier'?supplierDraft(input):purchaseOrderDraft(input);
 const reference=kind==='purchase'?(input.reference??'PO-'+randomUUID()):payload.reference;
 if(!ref(reference)||kind==='purchase'&&!ref(payload.supplier_reference))throw Error('Invalid record reference');
 return {kind,reference,payload,state:'draft'};
}
export function validateTransition(record,input){
 if(!record||!input||!Number.isSafeInteger(input.revision)||input.revision<0)throw Error('Invalid revision');
 if(record.revision!==input.revision)throw Error('Revision conflict; reload record');
 if(record.kind!=='purchase'||!transitions[record.state]?.includes(input.state))throw Error('Invalid purchase transition');
 return input.state;
}
export function businessStore(pool){
 async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const out=await fn(c);await c.query('COMMIT');return out;}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}}
 async function list(kind,after=''){
 if(!types.has(kind)||typeof after!=='string'||after!==''&&!ref(after))throw Error('Invalid record query');
 const rows=(await pool.query('SELECT kind,reference,payload,state,revision,created_at,updated_at FROM wearable_draft.business_records WHERE kind=$1 AND reference>$2 ORDER BY reference LIMIT 101',[kind,after])).rows;
 return {items:rows.slice(0,100),next_cursor:rows.length>100?rows[99].reference:null};
 }
 async function create(kind,input){const r=recordDraft(kind,input);return tx(async c=>{
 if(kind==='purchase'&&!(await c.query("SELECT 1 FROM wearable_draft.business_records WHERE kind='supplier' AND reference=$1",[r.payload.supplier_reference])).rowCount)throw Error('Invalid supplier reference');
 try{const out=(await c.query('INSERT INTO wearable_draft.business_records(kind,reference,payload,state) VALUES($1,$2,$3,$4) RETURNING *',[kind,r.reference,JSON.stringify(r.payload),r.state])).rows[0];
 await c.query("INSERT INTO wearable_draft.business_events(kind,reference,action,revision) VALUES($1,$2,'created',0)",[kind,r.reference]);return out;
 }catch(e){if(e.code==='23505')throw Error('Revision conflict; reference already exists');throw e;}
 });}
 async function transition(reference,input){if(!ref(reference))throw Error('Invalid purchase reference');return tx(async c=>{
 const old=(await c.query("SELECT * FROM wearable_draft.business_records WHERE kind='purchase' AND reference=$1 FOR UPDATE",[reference])).rows[0];
 if(!old)throw Error('Invalid purchase reference');
 const state=validateTransition(old,input);
 const r=(await c.query("UPDATE wearable_draft.business_records SET state=$2,revision=revision+1,updated_at=now() WHERE kind='purchase' AND reference=$1 RETURNING *",[reference,state])).rows[0];
 await c.query("INSERT INTO wearable_draft.business_events(kind,reference,action,revision) VALUES('purchase',$1,'transitioned',$2)",[reference,r.revision]);return r;
 });}
 async function report(){const rows=(await pool.query('SELECT kind,state,count(*)::integer AS count FROM wearable_draft.business_records GROUP BY kind,state ORDER BY kind,state')).rows;return {mode:'internal-records',groups:rows,external_submission:false};}
 return {list,create,transition,report};
}
