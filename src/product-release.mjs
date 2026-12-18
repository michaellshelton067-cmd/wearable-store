import {nativeDraft} from './native-product.mjs';
import {assetRequest} from './product-assets.mjs';
import {productProjection} from './product-schema.mjs';

export function releaseService(pool,transaction,workspace,check){
  async function attempt(id,revision){
    return transaction(pool,async c=>{
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[id]);
      const {rows:[job]}=await c.query(`SELECT * FROM wearable_draft.product_release
        WHERE id=$1 AND revision=$2 AND state IN ('scheduled','retry') AND due<=now() FOR UPDATE`,[id,revision]);
      if(!job)return;
      await c.query('SELECT pg_advisory_xact_lock_shared(784211007)');
      const actor={id:job.approved_by,can:g=>g==='read'||g==='price',scope:null};
      const row=await workspace(c,transaction).read(id,actor);
      if(row.revision!==revision||row.status!=='draft'){
        await c.query("UPDATE wearable_draft.product_release SET state='withdrawn',fault='Revision changed' WHERE operation=$1",[job.operation]);
        return;
      }
      let stage='Verify readiness and provider access';
      try{
        if(!row.readiness.every(r=>r.ready))throw Error();
        stage='Reconcile native Medusa revision';
        await nativeDraft(job.operation,row.fields.name,[],id,revision);
        stage='Reconcile private Payload revision';
        const {cost,prices,variants,promotion,priceList,...content}=row.fields;
        const payload=await assetRequest(id,actor,{action:'activate',operation:job.operation,content});
        if(!payload.identity||!payload.content)throw Error();
        const fields={...payload.content,variants};
        const projection={id,revision,fields,routes:row.routes,discovery:row.discovery,identity:payload.identity,
          links:row.links?.related||[],pages:row.discovery.pages.map(page=>productProjection({...row,fields},page))};
        await c.query("UPDATE wearable_draft.product_release SET state='superseded' WHERE id=$1 AND state='active'",[id]);
        await c.query(`UPDATE wearable_draft.product_release SET snapshot=$2,state='active',activated_at=now(),
          attempts=attempts+1,fault=NULL WHERE operation=$1`,[job.operation,projection]);
      }catch(error){
        if(error.code)throw error;
        await c.query(`UPDATE wearable_draft.product_release SET state='retry',attempts=attempts+1,fault=$2,
          due=now()+interval '60 seconds' WHERE operation=$1`,[job.operation,stage]);
      }
    });
  }
  async function transition(id,actor,input){
    const {revision,operation,action,reason,due}=input;
    check(actor.can('approval')||action==='submit'&&(actor.can('content')||actor.can('commerce')||actor.can('seo')));
    check(typeof reason==='string'&&reason.trim()&&reason.length<=240&&
      typeof operation==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation),422,'Reason and operation required');
    if(action==='exception'){
      return transaction(pool,async c=>{
        await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[id]);
        const row=await workspace(c,transaction).read(id,actor);
        check(row.revision===revision,409,'Revision changed');
        const issues=row.readiness.find(r=>r.locale===input.locale)?.issues.filter(i=>i.field===input.field);
        check(issues?.length&&issues.every(i=>i.severity==='warning'),422,'Only editorial warnings can be acknowledged');
        await c.query(`INSERT INTO wearable_draft.editorial_exception(id,revision,locale,field,reason,actor,operation)
          VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,[id,revision,input.locale,input.field,reason,actor.id,operation]);
        return {state:'acknowledged'};
      });
    }
    await transaction(pool,async c=>{
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[id]);
      await c.query('SELECT pg_advisory_xact_lock_shared(784211007)');
      const row=await workspace(c,transaction).read(id,actor);
      check(row.revision===revision&&row.status==='draft',409,'Revision changed');
      check(row.readiness.every(r=>r.ready),422,'Resolve readiness blockers before review');
      const evidence=row.readiness.map(r=>({locale:r.locale,issues:r.issues}));
      if(action==='submit'){
        const result=await c.query(`INSERT INTO wearable_draft.product_release(id,revision,operation,submitted_by,reason,evidence,state)
          VALUES ($1,$2,$3,$4,$5,$6,'review') ON CONFLICT DO NOTHING`,[id,revision,operation,actor.id,reason,JSON.stringify(evidence)]);
        if(!result.rowCount)check((await c.query('SELECT 1 FROM wearable_draft.product_release WHERE id=$1 AND revision=$2 AND operation=$3 AND submitted_by=$4',[id,revision,operation,actor.id])).rowCount,409,'Already submitted');
      }else{
        check(['approve','retry'].includes(action),422,'Unknown review action');
        const {rows:[job]}=await c.query('SELECT * FROM wearable_draft.product_release WHERE id=$1 AND revision=$2 AND operation=$3',[id,revision,operation]);
        check(job&&job.submitted_by!==actor.id&&(!job.approved_by||job.approved_by===actor.id));
        if(job.state==='active'||job.state==='scheduled')return;
        check(job.state===(action==='approve'?'review':'retry'),409,'Review changed');
        check(!due||Number.isFinite(Date.parse(due)),422,'Invalid activation time');
        await c.query(`UPDATE wearable_draft.product_release SET approved_by=$2,state='scheduled',
          due=coalesce($3::timestamptz,now()),reason=$4,evidence=$5 WHERE operation=$1`,
          [operation,actor.id,due||null,reason,JSON.stringify(evidence)]);
      }
    });
    if(action!=='submit')await attempt(id,revision);
    return (await pool.query('SELECT operation,state,fault,attempts,due FROM wearable_draft.product_release WHERE id=$1 AND revision=$2',[id,revision])).rows[0];
  }
  async function tick(){
    const {rows}=await pool.query("SELECT id,revision FROM wearable_draft.product_release WHERE state IN ('scheduled','retry') AND due<=now() ORDER BY due LIMIT 5");
    for(const job of rows)await attempt(job.id,job.revision);
  }
  return {transition,tick};
}
