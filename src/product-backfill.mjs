import {readFile} from 'node:fs/promises';
import {requireIdentities} from './product-identity.mjs';

const schema = await readFile(new URL('../db/product-identity.sql',import.meta.url),'utf8');
const tables = [
  ['product_identity','product_id,legacy_key',r=>[r.productId,r.key]],
  ['variant_identity','variant_id,product_id,sku',r=>[r.variantId,r.productId,r.sku]],
  ['editorial_identity','product_id,locale,document_id',r=>[r.productId,r.locale,String(r.documentId)]]
];

// Caller owns the transaction. Roll back the same statements for a full dry run.
export async function backfill(client,report) {
  const rows = requireIdentities(report);
  await client.query('SELECT pg_advisory_xact_lock(784211002)');
  await client.query(schema);
  const counts = {};
  for (const [table,columns,project] of tables) {
    const fields = columns.split(',');
    const params = fields.map((_,i)=>'$'+(i+1));
    const target = 'wearable_draft.'+table;
    counts[table] = 0;
    for (const tuple of new Set(rows.map(r=>JSON.stringify(project(r))))) {
      const values = JSON.parse(tuple);
      const inserted = await client.query(
        `INSERT INTO ${target} (${columns}) VALUES (${params}) ON CONFLICT DO NOTHING`,values);
      counts[table] += inserted.rowCount;
      if (!inserted.rowCount) {
        const condition = fields.map((k,i)=>k+'='+params[i]).join(' AND ');
        const match = await client.query(`SELECT 1 FROM ${target} WHERE ${condition} FOR UPDATE`,values);
        if (!match.rowCount) throw Error('Conflicting '+table+' mapping');
      }
    }
  }
  return counts;
}
