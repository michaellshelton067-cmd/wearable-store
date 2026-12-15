import {inspect,permissions} from '../admin/product-rules.mjs';
import {nativeDraft} from './native-product.mjs';
import {searchProducts} from './product-search.mjs';
import {createHash,timingSafeEqual} from 'node:crypto';

export class ProductError extends Error {
  constructor(status,message) { super(message); this.status=status; }
}
function check(ok,status=403,message='Product access denied') {
  if (!ok) throw new ProductError(status,message);
}
const fields=new Map(Object.entries(permissions));
export function productActor(token,role,config=process.env.PRODUCT_STAFF) {
  check(typeof token==='string' && /^[a-f0-9]{64}$/.test(token));
  const digest=createHash('sha256').update(token).digest();
  let users;
  try { users=JSON.parse(config); } catch { check(false); }
  check(Array.isArray(users) && users.length<=100 &&
    new Set(users.map(u=>u.id)).size===users.length &&
    new Set(users.map(u=>u.digest)).size===users.length);
  const user=users.find(u=>typeof u.digest==='string' && /^[a-f0-9]{64}$/.test(u.digest) &&
    timingSafeEqual(digest,Buffer.from(u.digest,'hex')));
  check(user && typeof user.id==='string' && /^[a-zA-Z0-9_-]{1,48}$/.test(user.id) &&
    Array.isArray(user.grants) && Array.isArray(user.products));
  const can=grant=>(role==='editor'||(role==='reader'&&grant==='read')) &&
    (user.grants.includes('administrator')||user.grants.includes(grant));
  check(can('read'));
  return {id:user.id,can,scope:user.products.includes('*')?null:user.products};
}

function validate(actor,input){
  const {revision,patch,reason,operation}=input??{};
  check(Number.isSafeInteger(revision)&&patch&&typeof patch==='object'&&!Array.isArray(patch)&&
    Object.keys(patch).length&&typeof reason==='string'&&reason.trim()&&reason.length<=200&&
    typeof operation==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation),
    422,'Invalid change request');
  for(const key of Object.keys(patch))check(fields.has(key)&&actor.can(fields.get(key)));
  const error=inspect(patch).issues.find(i=>i.severity==='blocker'&&Object.hasOwn(patch,i.field));
  check(!error,422,'Invalid '+error?.field);
}
export function productWorkspace(pool,transaction) {
  async function detail(c,id,actor,lock=false) {
    check(!actor.scope || actor.scope.includes(id));
    const {rows:[row]}=await c.query(`SELECT p.product_id id,p.legacy_key,
      coalesce(d.revision,0) revision,coalesce(d.status,'draft') status,
      coalesce(d.fields,'{}') fields FROM wearable_draft.product_identity p
      LEFT JOIN wearable_draft.product_proposal d ON d.id=p.product_id
      WHERE p.product_id=$1 ${lock?'FOR UPDATE OF p':''}`,[id]);
    check(row,404,'Product unavailable');
    return row;
  }
  function visible(row,actor) {
    const fields={...row.fields};
    if (!actor.can('price')) delete fields.cost;
    return {...row,fields};
  }
  async function save(c,id,actor,input) {
    const {revision,patch,reason,operation}=input??{};
    const archive=input?.action==='archive';
    if(archive){
      check(actor.can('archive'));
      check(typeof reason==='string'&&reason.trim()&&reason.length<=200&&typeof operation==='string'&&
        /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation)&&!patch,422,'Invalid archive');
    }else validate(actor,input);
    check(!actor.scope || actor.scope.includes(id));
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[id]);
    const row=await detail(c,id,actor,true);
    check(row.revision===revision && row.status==='draft',409,'Revision conflict. Reload the product.');
    const changed=archive?['status']:Object.keys(patch).filter(k=>row.fields[k]!==patch[k]);
    check(changed.length,422,'No changes');
    const next={...row,status:archive?'archived':'draft',revision:revision+1,fields:{...row.fields,...patch}};
    await c.query(`INSERT INTO wearable_draft.product_proposal (id,revision,fields,status) VALUES ($1,$2,$3,$4)
      ON CONFLICT (id) DO UPDATE SET status=excluded.status,fields=excluded.fields,revision=excluded.revision,updated_at=now()`,
      [id,next.revision,next.fields,next.status]);
    const audit=await c.query(`INSERT INTO wearable_draft.product_history
      (operation,id,revision,actor,reason,before_state,after_state,changed)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
      [operation,id,next.revision,actor.id,reason,row,next,changed]);
    check(audit.rowCount,409,'Operation already used');
    return visible(next,actor);
  }
  async function create(actor,input){
    check(actor.can('commerce')&&!actor.scope);
    validate(actor,input);
    check(input.revision===0 && input.patch.name && !input.action,422,'Name required');
    const {operation}=input;
    if(input.source){
      const original=await detail(pool,input.source,actor);
      check(input.sourceRevision===original.revision,409,'Source revision changed');
      const copy=Object.fromEntries(Object.entries(original.fields).filter(([key])=>
        actor.can(fields.get(key))&&!['cost','slug','alt'].includes(key)));
      input={...input,patch:{...copy,...input.patch}};
      validate(actor,input);
    }
    await pool.query(`INSERT INTO wearable_draft.product_creation(operation,actor,request)
      VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,[operation,actor.id,input]);
    return transaction(pool,async c=>{
      const {rows:[job]}=await c.query(`SELECT product_id FROM wearable_draft.product_creation
        WHERE operation=$1 AND actor=$2 AND request=$3 FOR UPDATE`,[operation,actor.id,input]);
      check(job,409,'Operation conflict');
      if(job.product_id)return visible(await detail(c,job.product_id,actor),actor);
      let id;
      try{id=await nativeDraft(operation,input.patch.name);}
      catch{throw new ProductError(503,'Medusa draft unconfirmed. Retry the same operation.');}
      await c.query('INSERT INTO wearable_draft.product_identity(product_id,legacy_key) VALUES ($1,$2)',[id,'private-draft-'+operation]);
      const result=await save(c,id,actor,input);
      await c.query('UPDATE wearable_draft.product_creation SET product_id=$1 WHERE operation=$2',[id,operation]);
      return result;
    });
  }
  return {
    create,
    list:(actor,params)=>searchProducts(pool,actor,params),
    read:async(id,actor)=>visible(await detail(pool,id,actor),actor),
    save:(id,actor,input)=>transaction(pool,c=>save(c,id,actor,input))
  };
}
