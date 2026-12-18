import {observeStock} from './product-stock.mjs';

export function adjustments({pool,transaction,detail,check}){
  return async(id,actor,input)=>{
    check(actor.can('commerce')&&(!actor.scope||actor.scope.includes(id)));
    const {operation,variant,location,before,after,reserved,reason,revision}=input;
    check(typeof operation==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation)&&
      typeof reason==='string'&&reason.trim()&&reason.length<=200&&before!==after&&after>=reserved&&
      [before,after,reserved].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000000),422,'Check count and reason');
    check(/^[a-f0-9]{64}$/.test(process.env.MEDUSA_PRODUCT_DRAFT_TOKEN||''),503,'Inventory write connection unavailable');
    const request={variant,location,before,after,reserved,revision,reason};
    const pending=await transaction(pool,async c=>{
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[id]);
      const row=await detail(c,id,actor);
      const {rows:[prior]}=await c.query('SELECT state,request=$4 AS matches FROM wearable_draft.product_adjustment WHERE operation=$1 AND id=$2 AND actor=$3',
        [operation,id,actor.id,request]);
      if(prior){
        check(prior.matches,409,'Operation conflict');
        return prior.state;
      }
      check(row.status==='draft'&&row.revision===revision&&row.fields.variants?.some(v=>v.id===variant&&!v.retired),409,'Revision or variant changed');
      const open=await c.query("SELECT 1 FROM wearable_draft.product_adjustment WHERE id=$1 AND state='checking'",[id]);
      check(!open.rowCount,409,'Reconcile previous adjustment first');
      const stock=await observeStock(c,row);
      const level=stock.items.find(v=>v.id===variant)?.locations.find(l=>l.location===location);
      check(level&&level.stocked===before&&level.reserved===reserved,409,'Native counts changed');
      await c.query("INSERT INTO wearable_draft.product_adjustment VALUES ($1,$2,$3,$4,'checking',now())",[operation,id,actor.id,request]);
      return 'send';
    });
    if(pending==='confirmed'||pending==='conflict')return {state:pending};
    let refused=false;
    if(pending==='send'){
      const url=new URL(process.env.MEDUSA_INTERNAL_URL);
      const token=process.env.MEDUSA_PRODUCT_DRAFT_TOKEN;
      // observeStock already restricted the origin before the write was recorded.
      if(token&&/^[a-f0-9]{64}$/.test(token)){
        await fetch(new URL('/internal/product-stock',url),{method:'POST',redirect:'error',
          headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
          body:JSON.stringify({id,variant,location,before,after,reserved}),signal:AbortSignal.timeout(15000)})
          .then(r=>{refused=[403,409,422].includes(r.status);return r.text();}).catch(()=>null);
      }
    }
    const stock=await observeStock(pool,await detail(pool,id,actor));
    const level=stock.items.find(v=>v.id===variant)?.locations.find(l=>l.location===location);
    const state=level?.stocked===after&&level.reserved<=after?'confirmed':refused?'conflict':'checking';
    if(state!=='checking')await pool.query("UPDATE wearable_draft.product_adjustment SET state=$2 WHERE operation=$1 AND state='checking'",[operation,state]);
    return {state};
  };
}
