export function createAggregateCache({client,ttl=30}={}){
 if(!Number.isInteger(ttl)||ttl<1||ttl>300)throw Error('Invalid cache TTL');
 const key='wearable:private:aggregate:v1:';
 return {async get(name,load){
 if(!['catalog-metrics','seo-audit'].includes(name))throw Error('Invalid cache key');
 if(client){try{const raw=await client.get(key+name);if(raw&&raw.length<=65536)return {source:'cache',value:JSON.parse(raw)};}catch{}}
 const value=await load();
 if(client){try{const raw=JSON.stringify(value);if(raw.length<=65536)await client.set(key+name,raw,'EX',ttl);}catch{}}
 return {source:'origin',value};
 }};
}
export async function connectAggregateCache(env=process.env){
 if(env.AGGREGATE_CACHE_ENABLED!=='true')return {cache:createAggregateCache(),close:async()=>{}};
 const u=new URL(env.REDIS_URL||'');
 if(u.protocol!=='redis:'||u.hostname!=='redis'||u.port!=='6379'||u.pathname!==''&&u.pathname!=='/'||u.search||u.hash)throw Error('Invalid private Redis configuration');
 const {default:Redis}=await import('ioredis');
 const client=new Redis(u.toString(),{lazyConnect:true,connectTimeout:1500,commandTimeout:1500,maxRetriesPerRequest:0,retryStrategy:()=>null,enableOfflineQueue:false});
 client.on('error',()=>{});
 try{await client.connect();}catch{}
 return {cache:createAggregateCache({client}),close:async()=>client.disconnect()};
}
