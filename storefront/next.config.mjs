import {fileURLToPath} from 'node:url';
const workspaceRoot=fileURLToPath(new URL('../',import.meta.url));
const config={turbopack:{root:workspaceRoot},outputFileTracingRoot:workspaceRoot,serverExternalPackages:['pg'],poweredByHeader:false,async headers(){return [{source:'/:path*',headers:[{key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'},{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'no-referrer'},{key:'X-Frame-Options',value:'DENY'}]},{source:'/',headers:[{key:'Cache-Control',value:'private, no-store'}]}]}};
export default config;
