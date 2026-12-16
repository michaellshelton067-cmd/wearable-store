export async function categoryState(db,category){
  if(!category)return {archived:false,revision:0};
  const {rows:[state]}=await db.query(`SELECT archived,revision FROM wearable_draft.category_event
    WHERE name=lower(trim($1)) ORDER BY revision DESC LIMIT 1`,[category]);
  return state||{archived:false,revision:0};
}
export function categoryAction(pool,transaction,check){
  return (actor,{category,operation,revision,archived,reason})=>transaction(pool,async db=>{
    check(!actor.scope&&actor.can('merchandise')&&actor.can('approval'));
    check(typeof category==='string'&&category.trim()&&category.length<=160&&typeof archived==='boolean'&&
      typeof reason==='string'&&reason.trim()&&reason.length<=200&&typeof operation==='string'&&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation),422,'Invalid category decision');
    await db.query('SELECT pg_advisory_xact_lock(784211007)');
    const {rows:[prior]}=await db.query(`SELECT archived,revision,actor=$2 AND name=lower(trim($3)) AND reason=$4 AS matches
      FROM wearable_draft.category_event WHERE operation=$1`,[operation,actor.id,category,reason]);
    if(prior){
      check(prior.matches&&prior.revision===revision+1&&prior.archived===archived,409,'Category operation changed');
      return {archived,revision:prior.revision};
    }
    const state=await categoryState(db,category);
    check(state.revision===revision&&state.archived!==archived,409,'Category changed');
    if(archived){
      const active=await db.query(`SELECT 1 FROM wearable_draft.product_release r
        JOIN wearable_draft.product_proposal p USING(id)
        WHERE r.state IN ('active','retry','scheduled') AND
          lower(trim(coalesce(r.snapshot->'fields'->>'category',p.fields->>'category')))=lower(trim($1)) LIMIT 1`,[category]);
      check(!active.rowCount,409,'Reassign active products and finish pending releases first');
      check((await db.query("SELECT 1 FROM wearable_draft.product_proposal WHERE fields->>'category'=$1 LIMIT 1",[category])).rowCount,404,'Unknown category');
    }
    await db.query(`INSERT INTO wearable_draft.category_event(operation,name,revision,archived,actor,reason)
      VALUES($1,lower(trim($2)),$3,$4,$5,$6)`,[operation,category,revision+1,archived,actor.id,reason]);
    await db.query(`DELETE FROM wearable_draft.product_checks c USING wearable_draft.product_proposal d
      WHERE d.id=c.id AND lower(trim(d.fields->>'category'))=lower(trim($1))`,[category]);
    return {archived,revision:revision+1};
  });
}
