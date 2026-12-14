import {randomUUID,createHash} from 'node:crypto';
import {supportDraft,experimentAssignment} from './enterprise-commerce.mjs';
const ref=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
const eventKinds=new Set(['inventory.review_requested','customer.segment_requested','support.case_opened','support.case_updated','experiment.review_requested']);
const nextStates={open:['in_review','closed'],in_review:['closed','open'],closed:[]};
export const enterpriseSchema=`
CREATE TABLE IF NOT EXISTS wearable_draft.enterprise_events (
 id uuid PRIMARY KEY, kind text NOT NULL, reference text NOT NULL, dedupe_key text NOT NULL UNIQUE,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','processed')), created_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz
);
CREATE TABLE IF NOT EXISTS wearable_draft.enterprise_tasks (
 event_id uuid PRIMARY KEY REFERENCES wearable_draft.enterprise_events(id), kind text NOT NULL,
 reference text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wearable_draft.support_cases (
 reference text PRIMARY KEY, category text NOT NULL, summary text NOT NULL, state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','in_review','closed')),
 revision integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wearable_draft.experiment_assignments (
 experiment text NOT NULL, subject_hash text NOT NULL, variant text NOT NULL CHECK(variant IN ('control','variant')), created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(experiment,subject_hash)
);`;
export function enterpriseStore(pool){
 async function tx(fn){const c=await pool.connect();try{await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}}
 async function event(c,kind,reference,key){
 if(!eventKinds.has(kind)||!ref(reference)||!ref(key))throw Error('Invalid event');
 const hash=createHash('sha256').update(kind+':'+reference+':'+key).digest('hex');
 return (await c.query("INSERT INTO wearable_draft.enterprise_events(id,kind,reference,dedupe_key) VALUES($1,$2,$3,$4) ON CONFLICT(dedupe_key) DO UPDATE SET dedupe_key=excluded.dedupe_key RETURNING id,kind,reference,state",[randomUUID(),kind,reference,hash])).rows[0];
 }
 async function enqueue(input){const {kind,reference,key}=input||{};if(!['inventory.review_requested','customer.segment_requested','experiment.review_requested'].includes(kind))throw Error('Invalid manual event');return event(pool,kind,reference,key);}
 async function processNext(){return tx(async c=>{
 const e=(await c.query("SELECT id,kind,reference FROM wearable_draft.enterprise_events WHERE state='pending' ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1")).rows[0];if(!e)return null;
 await c.query('INSERT INTO wearable_draft.enterprise_tasks(event_id,kind,reference) VALUES($1,$2,$3) ON CONFLICT(event_id) DO NOTHING',[e.id,e.kind,e.reference]);
 await c.query("UPDATE wearable_draft.enterprise_events SET state='processed',processed_at=now() WHERE id=$1",[e.id]);return {...e,state:'processed',external_actions:false};
 });}
 async function openCase(input){const r=supportDraft(input);return tx(async c=>{
 try{const row=(await c.query('INSERT INTO wearable_draft.support_cases(reference,category,summary) VALUES($1,$2,$3) RETURNING *',[r.reference,r.category,r.summary])).rows[0];await event(c,'support.case_opened',r.reference,'created');return {...row,send_enabled:false,refund_enabled:false};}catch(e){if(e.code==='23505')throw Error('Revision conflict; support case exists');throw e;}
 });}
 async function updateCase(reference,input){if(!ref(reference)||!input||!Number.isInteger(input.revision)||input.revision<0)throw Error('Invalid support transition');return tx(async c=>{
 const old=(await c.query('SELECT * FROM wearable_draft.support_cases WHERE reference=$1 FOR UPDATE',[reference])).rows[0];if(!old)throw Error('Invalid support case');
 if(old.revision!==input.revision)throw Error('Revision conflict; reload case');if(!nextStates[old.state].includes(input.state))throw Error('Invalid support transition');
 const row=(await c.query('UPDATE wearable_draft.support_cases SET state=$2,revision=revision+1,updated_at=now() WHERE reference=$1 RETURNING *',[reference,input.state])).rows[0];await event(c,'support.case_updated',reference,String(row.revision));return {...row,send_enabled:false,refund_enabled:false};
 });}
 async function assign(input){const a=experimentAssignment(input);const subject=createHash('sha256').update(input.experiment+':'+input.anonymous_reference).digest('hex');
 const row=(await pool.query('INSERT INTO wearable_draft.experiment_assignments(experiment,subject_hash,variant) VALUES($1,$2,$3) ON CONFLICT(experiment,subject_hash) DO UPDATE SET subject_hash=excluded.subject_hash RETURNING experiment,variant',[a.experiment,subject,a.variant])).rows[0];return {...row,mode:'private-test',traffic_routing_enabled:false};
 }
 async function overview(){const [events,cases,experiments]=await Promise.all([pool.query('SELECT id,kind,reference,state,created_at FROM wearable_draft.enterprise_events ORDER BY created_at DESC LIMIT 100'),pool.query('SELECT reference,category,state,revision,created_at FROM wearable_draft.support_cases ORDER BY created_at DESC LIMIT 100'),pool.query('SELECT experiment,variant,count(*)::integer AS count FROM wearable_draft.experiment_assignments GROUP BY experiment,variant ORDER BY experiment,variant LIMIT 100')]);return {events:events.rows,cases:cases.rows,experiments:experiments.rows,external_actions:false};}
 async function getCase(reference){if(!ref(reference))throw Error('Invalid case reference');return (await pool.query('SELECT * FROM wearable_draft.support_cases WHERE reference=$1',[reference])).rows[0]??null;}
 return {enqueue,processNext,openCase,updateCase,getCase,assign,overview};
}
