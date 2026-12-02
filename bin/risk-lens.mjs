#!/usr/bin/env node
import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {once} from 'node:events';
const help=`Risk Lens Community CLI

Use: npm run cli -- COMMAND --data /absolute/private/workspace [options]
Commands:
  accounts                         List local account partitions
  account-create --file input.json  Create an account from a JSON object
  projects                         List projects in the selected account
  project-create --file input.json  Create a project from a JSON object
  command --project ID --file input.json  Submit a revision-bound project command
  export --project ID --output dossier.json  Export an authorized complete dossier
  restore --file dossier.json       Restore an exported account dossier

Options: --account ID (default local-default), --data PATH, --file PATH,
         --project ID, --output PATH
Manual local operations use the same service as the application. This CLI does
not start harvesting, cloud synchronization, a model or a background worker.
`;
const args=process.argv.slice(2),command=args.shift()||'help';
if(command==='help'||command==='--help'){process.stdout.write(help);process.exit(0);}
const allowed=new Set(['accounts','account-create','projects','project-create','command','export','restore']);
if(!allowed.has(command))throw Error('Unknown command. Use help.');
const options={};
for(let i=0;i<args.length;i+=2){if(!['--data','--account','--project','--file','--output'].includes(args[i])||args[i+1]===undefined||options[args[i]])throw Error('Choose unique documented option/value pairs.');options[args[i]]=args[i+1];}
if(!options['--data'])throw Error('Choose an explicit private --data directory.');
const readInput=async()=>{if(!options['--file'])throw Error('Supply --file with a JSON object.');const bytes=await readFile(resolve(options['--file']));if(bytes.length>64*1024*1024)throw Error('Input exceeds the 64 MiB request bound.');return JSON.parse(bytes);};
const {createLocalWorkspaceServer}=await import('../server/local-workspace.mjs');
const server=createLocalWorkspaceServer({directory:resolve(options['--data'])});
server.listen(0,'127.0.0.1');await once(server,'listening');
try{
 const origin='http://127.0.0.1:'+server.address().port;
 let path,method='GET',body;
 const project=()=>{if(!/^[A-Za-z0-9_.:-]{1,192}$/.test(options['--project']||''))throw Error('Choose a project ID.');return encodeURIComponent(options['--project']);};
 if(command==='accounts')path='/api/storage-accounts';
 if(command==='account-create'){path='/api/storage-accounts';method='POST';body=await readInput();}
 if(command==='projects')path='/api/projects';
 if(command==='project-create'){path='/api/projects';method='POST';body=await readInput();}
 if(command==='command'){path='/api/projects/'+project()+'/commands';method='POST';body=await readInput();}
 if(command==='export'){path='/api/projects/'+project()+'/export';if(!options['--output'])throw Error('Choose a private --output file.');}
 if(command==='restore'){path='/api/storage-accounts/restore';method='POST';body={package:await readInput()};}
 const response=await fetch(origin+path,{method,headers:{'content-type':'application/json','x-esia-workspace':'local','x-esia-account':options['--account']||'local-default'},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(30000)});
 const result=await response.json();if(!response.ok)throw Error(result.error||'Local operation failed: '+response.status);
 const serialized=JSON.stringify(result,null,2)+'\n';
 if(command==='export'){await writeFile(resolve(options['--output']),serialized,{flag:'wx',mode:0o600});process.stdout.write(JSON.stringify({exported:true,output:resolve(options['--output'])})+'\n');}
 else process.stdout.write(serialized);
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
