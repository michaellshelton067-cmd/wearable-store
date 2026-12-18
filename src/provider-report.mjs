export async function providerReport(pool){
 const tables=(await pool.query("SELECT to_regclass('public.sandbox_payments') AS payments,to_regclass('public.sandbox_payment_events') AS events")).rows[0];
 if(!tables.payments&&!tables.events)return null;
 if(!tables.payments||!tables.events)throw Error('Incomplete payment schema');
 const {rows}=await pool.query(`
  WITH recent AS (
   SELECT id,provider,state,amount,updated_at
   FROM public.sandbox_payments WHERE provider IS NOT NULL
   ORDER BY updated_at DESC,id LIMIT 50
  )
  SELECT r.*,coalesce(history.entries,'[]') AS history
  FROM recent r
  LEFT JOIN LATERAL (
   SELECT json_agg(entry ORDER BY entry.created_at DESC) AS entries FROM (
    SELECT kind,created_at FROM public.sandbox_payment_events
    WHERE payment_id=r.id ORDER BY id DESC LIMIT 10
   ) entry
  ) history ON true
  ORDER BY r.updated_at DESC,r.id
 `);
 return rows;
}
