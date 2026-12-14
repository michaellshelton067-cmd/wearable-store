import {spawn} from 'node:child_process';
import {privateRuntime} from '../lib/private-runtime.mjs';
const {port,host}=privateRuntime();
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname',host,'--port',String(port)],{stdio:'inherit'});
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>child.kill(signal));
child.on('error',()=>{console.error('Private storefront failed to start');process.exit(1);});
child.on('exit',(code,signal)=>process.exit(code??(signal?1:0)));
