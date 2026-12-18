const allowed=['category','type','collections','tags','shipping','brand','vendor','attributes','compatibility','sizing','returns','delivery','intent'];
export function presets({pool,transaction,check,validate}){
  return async(actor,input)=>{
    if(!input)return (await pool.query('SELECT name,kind,version,settings FROM wearable_draft.product_presets WHERE actor=$1 ORDER BY name,version DESC',[actor.id])).rows;
    const {name,kind,version,settings}=input;
    check(typeof name==='string'&&/^[\p{L}\p{N}_ -]{1,60}$/u.test(name)&&name.trim()&&settings&&
      !Array.isArray(settings)&&typeof settings==='object'&&Number.isSafeInteger(version),422,'Invalid preset');
    if(kind==='template'){
      check(Object.keys(settings).every(k=>allowed.includes(k)),422,'Only reusable product fields allowed');
      validate(actor,{patch:settings,reason:'Template',revision:0,operation:crypto.randomUUID()});
    }else check(kind==='view'&&Object.keys(settings).every(k=>['query','hidden'].includes(k))&&
      typeof settings.query==='string'&&settings.query.length<=2000&&Array.isArray(settings.hidden)&&
      settings.hidden.every(n=>Number.isInteger(n)&&n>0&&n<6),422,'Invalid saved filters');
    return transaction(pool,async c=>{
      await c.query('SELECT pg_advisory_xact_lock(784211006)');
      const {rows:[row]}=await c.query('SELECT coalesce(max(version),0) latest FROM wearable_draft.product_presets WHERE actor=$1 AND kind=$2 AND name=$3',[actor.id,kind,name]);
      check(row.latest===version,409,'Preset changed. Reload the list.');
      await c.query('INSERT INTO wearable_draft.product_presets(actor,kind,name,version,settings) VALUES($1,$2,$3,$4,$5)',
        [actor.id,kind,name,version+1,settings]);
      return {version:version+1};
    });
  };
}
