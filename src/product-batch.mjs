import {createHash,randomUUID} from 'node:crypto';
import {columns,csvRows,csvText} from './product-csv.mjs';

export function batchService({pool,transaction,check,validate,detail,save,ProductError}){
  return (actor,input)=>transaction(pool,async c=>{
    const {operation,action,reason,csv,mapping}=input;
    check(['apply','preview','export'].includes(action),422,'Invalid batch action');
    let rows=input.rows;
    if(csv!==undefined){
      try{rows=csvRows(csv,mapping);}catch{throw new ProductError(422,'Invalid CSV or column mapping');}
    }
    check(Array.isArray(rows)&&rows.length>0&&rows.length<=1000,422,'Select 1 to 1000 products');
    const digest=createHash('sha256').update(JSON.stringify({rows,reason})).digest('hex');
    if(action==='export')check(actor.can('export'));
    if(action==='apply'){
      check(typeof operation==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation),422,'Invalid operation');
      await c.query('SELECT pg_advisory_xact_lock(784211005)');
      const {rows:[prior]}=await c.query('SELECT * FROM wearable_draft.product_batch WHERE operation=$1',[operation]);
      if(prior){
        check(prior.actor===actor.id&&prior.digest===digest&&rows.every(r=>!actor.scope||actor.scope.includes(r.id)),409,'Batch conflict');
        return prior.result;
      }
    }
    const seen=new Set(),errors=[],diff=[],exports=[],edits=[];
    for(const [index,item] of rows.entries()){
      try{
        check(item&&!item.error&&typeof item.id==='string'&&/^prod_[a-zA-Z0-9]+$/.test(item.id)&&!seen.has(item.id),422,'Unsafe, duplicate or invalid row');
        seen.add(item.id);
        const row=await detail(c,item.id,actor);
        check(row.revision===item.revision,409,'Stale revision');
        if(action==='export'){
          exports.push({...row.fields,id:row.id,revision:row.revision});
          continue;
        }
        const edit={revision:item.revision,patch:item.patch,reason,operation:randomUUID()};
        validate(actor,edit);
        check(row.status==='draft'&&Object.keys(item.patch).every(k=>columns.slice(2).includes(k)&&
          !/^[\s\uFEFF]*[=+@-]/.test(item.patch[k])),422,'Unsupported bulk field or formula');
        const changes=Object.entries(item.patch).filter(([key,value])=>row.fields[key]!==value);
        if(!changes.length)continue;
        diff.push({id:row.id,changes:changes.map(([key,value])=>({key,before:row.fields[key]??null,after:value}))});
        edits.push([item.id,edit]);
      }catch(error){
        if(!(error instanceof ProductError))throw error;
        errors.push({row:index+1,error:error.message});
      }
    }
    if(errors.length)return {errors,applied:0};
    if(action==='export')return {csv:csvText(exports)};
    if(action==='preview')return {diff,errors,applied:0};
    for(const [id,edit] of edits)await save(c,id,actor,edit);
    const result={errors,applied:edits.length,operation};
    await c.query('INSERT INTO wearable_draft.product_batch(operation,actor,digest,result) VALUES ($1,$2,$3,$4)',
      [operation,actor.id,digest,result]);
    return result;
  });
}
