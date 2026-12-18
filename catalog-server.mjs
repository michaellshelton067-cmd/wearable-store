import pg from 'pg';
import {catalogServer,readerConfig,verifyReader} from './src/catalog-reader.mjs';

const {port,connectionString}=readerConfig(process.env);
const pool=new pg.Pool({connectionString,max:5,connectionTimeoutMillis:5000,statement_timeout:5000,
  options:'-c default_transaction_read_only=on'});
pool.on('error',()=>console.error('Catalog database unavailable'));
try{
  await verifyReader(pool);
  const server=catalogServer(pool);
  server.listen(port,'127.0.0.1',()=>console.log('Private catalog listening on loopback port '+port));
  for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(()=>pool.end()));
}catch{
  await pool.end();
  throw Error('Unable to start the catalog with a restricted read-only database role');
}
