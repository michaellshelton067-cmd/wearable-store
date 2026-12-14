import {createHash,randomUUID} from 'node:crypto';
import {supplierObservation,reconcileInventory,segmentCustomers} from './commerce-intelligence.mjs';
const kinds=new Set(['inventory_reconcile','customer_segments']);
const isRef=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(v);
export const intelligenceSchema=`
CREATE TABLE IF NOT EXISTS wearable_draft.supplier_observations (
 supplier_reference text NOT NULL, sku text NOT NULL REFERENCES wearable_draft.variants(sku),
 quantity integer NOT NULL CHECK(quantity>=0), unit_cost_cents integer NOT NULL CHECK(unit_cost_cents>=0),
 observed_at timestamptz NOT NULL, evidence text NOT NULL,
 PRIMARY KEY(supplier_reference,sku)
);
CREATE TABLE IF NOT EXISTS wearable_draft.internal_jobs (
 id uuid PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('inventory_reconcile','customer_segments')),
 idempotency_key text NOT NULL UNIQUE, state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','completed','failed')),
 attempts integer NOT NULL DEFAULT 0, lease_token uuid, lease_until timestamptz,
 result jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);`;
export function intelligenceStore(pool){
 async function observe(input){
 const r=supplierObservation(input);
 if(Date.parse(r.observed_at)>Date.now()+60000)throw Error('Invalid future observation');
 const result=await pool.query(`INSERT INTO wearable_draft.supplier_observations(supplier_reference,sku,quantity,unit_cost_cents,observed_at,evidence)
 SELECT $1,$2,$3,$4,$5,$6 WHERE EXISTS(SELECT 1 FROM wearable_draft.business_records WHERE kind='supplier' AND reference=$1 AND state<>'canceled')
 ON CONFLICT(supplier_reference,sku) DO UPDATE SET quantity=excluded.quantity,unit_cost_cents=excluded.unit_cost_cents,observed_at=excluded.observed_at,evidence=excluded.evidence
 WHERE wearable_draft.supplier_observations.observed_at<excluded.observed_at RETURNING supplier_reference,sku,quantity,unit_cost_cents,observed_at`,[r.supplier_reference,r.sku,r.quantity,r.unit_cost_cents,r.observed_at,r.evidence]);
 if(!result.rowCount)throw Error('Revision conflict; supplier missing or observation not newer');return {...result.rows[0],writeback_enabled:false};
 }
 async function inventory(){
 const rows=(await pool.query('SELECT supplier_reference,sku,quantity,unit_cost_cents,observed_at,evidence FROM wearable_draft.supplier_observations ORDER BY sku,supplier_reference LIMIT 10001')).rows;
 return reconcileInventory(rows.map(r=>({...r,observed_at:new Date(r.observed_at).toISOString()})));
 }
 async function segments(){
 const rows=(await pool.query("SELECT payload FROM wearable_draft.business_records WHERE kind='customer' AND state<>'canceled' LIMIT 10001")).rows;return segmentCustomers(rows);
 }
 async function enqueue(kind,key){
 if(!kinds.has(kind)||!isRef(key))throw Error('Invalid internal job');
 const id=randomUUID(),hash=createHash('sha256').update(kind+':'+key).digest('hex');
 const r=await pool.query("INSERT INTO wearable_draft.internal_jobs(id,kind,idempotency_key) VALUES($1,$2,$3) ON CONFLICT(idempotency_key) DO UPDATE SET idempotency_key=excluded.idempotency_key RETURNING id,kind,state,attempts",[id,kind,hash]);return r.rows[0];
 }
 async function runNext(){
 await pool.query("UPDATE wearable_draft.internal_jobs SET state='failed',lease_token=NULL,lease_until=NULL,updated_at=now() WHERE state='running' AND lease_until<now() AND attempts>=3");
 const token=randomUUID();
 const r=await pool.query(`WITH next AS (SELECT id FROM wearable_draft.internal_jobs WHERE attempts<3 AND (state='queued' OR (state='running' AND lease_until<now())) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
 UPDATE wearable_draft.internal_jobs j SET state='running',attempts=attempts+1,lease_token=$1,lease_until=now()+interval '60 seconds',updated_at=now() FROM next WHERE j.id=next.id RETURNING j.id,j.kind,j.attempts`,[token]);
 const job=r.rows[0];if(!job)return null;
 try{const result=job.kind==='inventory_reconcile'?await inventory():await segments();const done=await pool.query("UPDATE wearable_draft.internal_jobs SET state='completed',result=$3,lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2 RETURNING id,kind,state,attempts",[job.id,token,JSON.stringify(result)]);return done.rows[0]??null;}
 catch{const failed=await pool.query("UPDATE wearable_draft.internal_jobs SET state=CASE WHEN attempts>=3 THEN 'failed' ELSE 'queued' END,lease_token=NULL,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2 RETURNING id,kind,state,attempts",[job.id,token]);return failed.rows[0]??null;}
 }
 async function jobs(){return {items:(await pool.query('SELECT id,kind,state,attempts,created_at,updated_at FROM wearable_draft.internal_jobs ORDER BY created_at DESC LIMIT 100')).rows,external_actions:false};}
 return {observe,inventory,segments,enqueue,runNext,jobs};
}
