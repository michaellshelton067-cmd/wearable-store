import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

export function inventory(packages){
 const entries=[];
 for(const [path,pkg] of Object.entries(packages)){
  if(!path)continue;
  const name=pkg.name??path.split('node_modules/').at(-1);
  if(!name||!pkg.version)throw Error('Unresolved installed dependency');
  const license=typeof pkg.license==='string'?pkg.license.trim():'';
  entries.push({name,version:pkg.version,license:license||'NOASSERTION',
   scope:pkg.dev?'development':'runtime',path});
 }
 if(!entries.length)throw Error('No installed dependencies');
 entries.sort((a,b)=>a.path.localeCompare(b.path,'en'));
 return {count:entries.length,missingLicense:entries.filter(e=>e.license==='NOASSERTION').length,entries};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const projects={};
 for(const dir of ['.','storefront','providers/medusa','providers/payload']){
  const lock=JSON.parse(readFileSync(join(dir,'node_modules','.package-lock.json'),'utf8'));
  const manifest=JSON.parse(readFileSync(join(dir,'package.json'),'utf8'));
  for(const name of Object.keys({...manifest.dependencies,...manifest.devDependencies})){
   if(!lock.packages['node_modules/'+name])throw Error('Install '+name+' in '+dir+' before generating the inventory');
  }
  projects[dir]=inventory(lock.packages);
 }
 console.log(JSON.stringify({node:process.version,platform:process.platform,architecture:process.arch,projects},null,2));
}
