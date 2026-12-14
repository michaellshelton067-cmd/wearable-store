import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {realpathSync} from 'node:fs';
import {resolve,dirname,basename} from 'node:path';
const services=['admin','storefront','medusa','payload','redis'];
export function validateRelease(config){
 if(!config||typeof config!=='object'||!config.services||Object.keys(config.services).sort().join(',')!==services.slice().sort().join(','))throw Error('Invalid release service set');
 for(const [name,s] of Object.entries(config.services)){
 if(typeof s.image!=='string'||!/^sha256:[a-f0-9]{64}$/.test(s.image)&&!/@sha256:[a-f0-9]{64}$/.test(s.image))throw Error('Immutable image required: '+name);
 if(s.build||s.privileged||s.network_mode||s.pid||s.devices?.length||s.cap_add?.length||s.volumes?.some(v=>typeof v!=='object'||v.type==='bind'))throw Error('Unsafe release configuration');
 if((s.ports||[]).some(p=>typeof p!=='object'||p.host_ip!=='127.0.0.1'))throw Error('Non-loopback port');
 if(name==='redis'&&(s.ports||[]).length)throw Error('Redis must be internal');
 }
 return true;
}
export async function releaseSwitch({candidate,previous,apply,healthy}){
 if(candidate===previous)throw Error('Distinct release required');
 try{await apply(candidate);if(!await healthy())throw Error('Candidate health failed');return {status:'candidate_verified',rollback:false};}
 catch{await apply(previous);if(!await healthy())throw Error('Rollback health failed; operator intervention required');return {status:'rolled_back',rollback:true};}
}
function run(args){const r=spawnSync('docker',args,{encoding:'utf8',timeout:180000,maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe']});if(r.status!==0)throw Error('Docker command failed');return r.stdout;}
async function main(){
 const args=process.argv.slice(2),apply=args.includes('--apply'),paths=args.filter(x=>x!=='--apply');
 if(paths.length!==2)throw Error('Usage: node scripts/release-switch.mjs candidate.yml previous.yml [--apply]');
 const root=realpathSync('/opt/wearable-private-v34');
 const files=paths.map(x=>{const p=realpathSync(resolve(x));if(dirname(p)!==root||!/^release-[A-Za-z0-9_-]+\.ya?ml$/.test(basename(p)))throw Error('Invalid release path');return p;});
 const compose=(file,rest)=>run(['compose','--project-directory',root,'-p','wearable-private-v34','-f',file,...rest]);
 for(const file of files){const config=JSON.parse(compose(file,['config','--format','json']));validateRelease(config);for(const s of Object.values(config.services))run(['image','inspect',s.image]);}
 if(!apply){console.log('Release manifests and local immutable images validated; no deployment performed.');return;}
 if(process.env.WEARABLE_RELEASE_APPROVED!=='true')throw Error('Explicit release approval required');
 const probe=async()=>{try{const h=await fetch('http://127.0.0.1:13000/api/healthz',{signal:AbortSignal.timeout(5000)});const d=await h.json();if(!h.ok||d.variants!==48||d.checkout_available!==false)return false;for(const p of ['http://127.0.0.1:14174/healthz','http://127.0.0.1:19000/health','http://127.0.0.1:13001/api/healthz'])if(!(await fetch(p,{signal:AbortSignal.timeout(5000)})).ok)return false;return true;}catch{return false;}};
 const healthy=async()=>{for(let i=0;i<20;i++){if(await probe())return true;await new Promise(r=>setTimeout(r,3000));}return false;};
 const r=await releaseSwitch({candidate:files[0],previous:files[1],apply:async f=>{compose(f,['up','-d','--no-build','--pull','never','--wait','--wait-timeout','120']);},healthy});console.log(JSON.stringify(r));if(r.rollback)process.exitCode=1;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(()=>{console.error('Release validation or switching failed. Inspect approved local manifests and service health.');process.exitCode=1;});
