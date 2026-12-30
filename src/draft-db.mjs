import { DatabaseSync } from 'node:sqlite';
import { catalog } from './commerce.mjs';
import { validGtin, contribution } from './catalog-intelligence.mjs';
const fields=['gtin','stock_quantity','retail_price_cents','supplier_cost_cents','source_note'];
export function openDraftDb(path=':memory:') {
 const db=new DatabaseSync(path); db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS variants(sku TEXT PRIMARY KEY, finish TEXT NOT NULL, size INTEGER NOT NULL, reference_price_cents INTEGER NOT NULL, gtin TEXT UNIQUE, stock_quantity INTEGER, retail_price_cents INTEGER, supplier_cost_cents INTEGER, source_note TEXT, revision INTEGER NOT NULL DEFAULT 0, updated_at TEXT);
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, sku TEXT NOT NULL REFERENCES variants(sku), old_revision INTEGER NOT NULL, new_revision INTEGER NOT NULL, changed_fields TEXT NOT NULL, created_at TEXT NOT NULL);`);
 // Remove the retired Oura Ring 5 catalogue from existing local draft databases.
 // Keep unrelated SKU records and their audit history intact.
 db.exec('BEGIN IMMEDIATE');
 try {
  db.exec("DELETE FROM audit WHERE sku IN (SELECT sku FROM variants WHERE sku LIKE 'OR5-%')");
  db.exec("DELETE FROM variants WHERE sku LIKE 'OR5-%'");
  const seed=db.prepare('INSERT OR IGNORE INTO variants(sku,finish,size,reference_price_cents) VALUES(?,?,?,?)');
  for(const v of catalog)seed.run(v.sku,v.finish,v.size,v.unit_price_cents);
  db.exec('COMMIT');
 } catch(e) { db.exec('ROLLBACK'); db.close(); throw e; }
 const get=sku=>db.prepare('SELECT * FROM variants WHERE sku=?').get(sku);
 const list=()=>db.prepare('SELECT * FROM variants ORDER BY finish,size').all();
 function update(sku,patch){
  if(!patch||typeof patch!=='object'||Array.isArray(patch)||!Number.isSafeInteger(patch.revision)||patch.revision<0)throw new Error('Expected revision is required');
  if(Object.keys(patch).some(k=>k!=='revision'&&!fields.includes(k)))throw new Error('Unknown or immutable field');
  const keys=fields.filter(k=>Object.hasOwn(patch,k));if(!keys.length)throw new Error('No changes supplied');
  for(const k of keys){const v=patch[k];if(v===null)continue;if(k==='gtin'){if(!validGtin(v))throw new Error('Invalid GTIN checksum or length');}else if(k==='source_note'){if(typeof v!=='string'||v.length>500||!v.trim())throw new Error('Source note must be 1–500 characters');}else if(!Number.isSafeInteger(v)||v<0||v>1000000000||(k==='retail_price_cents'&&v===0))throw new Error('Invalid nonnegative integer quantity or cents');}
  db.exec('BEGIN IMMEDIATE');try{const old=get(sku);if(!old)throw new Error('Unknown SKU');if(old.revision!==patch.revision)throw new Error('Revision conflict; reload the record');const next={...old,...patch};if(fields.some(k=>k!=='source_note'&&next[k]!==null)&&!next.source_note?.trim())throw new Error('Record the source of supplied data');if(next.gtin&&db.prepare('SELECT sku FROM variants WHERE gtin=? AND sku<>?').get(next.gtin,sku))throw new Error('GTIN already assigned to another variant');const now=new Date().toISOString();db.prepare(`UPDATE variants SET ${keys.map(k=>k+'=?').join(',')}, revision=revision+1, updated_at=? WHERE sku=?`).run(...keys.map(k=>patch[k]),now,sku);db.prepare('INSERT INTO audit(sku,old_revision,new_revision,changed_fields,created_at) VALUES(?,?,?,?,?)').run(sku,old.revision,old.revision+1,JSON.stringify(keys),now);db.exec('COMMIT');return get(sku);}catch(e){db.exec('ROLLBACK');throw e;}
 }
 function overview(){const rows=list();return {mode:'private-draft',count:rows.length,gtin_entered:rows.filter(v=>v.gtin!==null).length,stock_entered:rows.filter(v=>v.stock_quantity!==null).length,price_entered:rows.filter(v=>v.retail_price_cents!==null).length,cost_entered:rows.filter(v=>v.supplier_cost_cents!==null).length,publication_enabled:false,checkout_enabled:false,rows};}
 return {get,list,update,overview,audit:()=>db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all(),close:()=>db.close()};
}
