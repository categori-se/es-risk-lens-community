import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createLocalWorkspaceServer} from '../server/local-workspace.mjs';
export async function checkInstallation(){
 const directory=await mkdtemp(join(tmpdir(),'risk-lens-community-acceptance-')),servers=[];
 const start=async name=>{const server=createLocalWorkspaceServer({directory:join(directory,name),capture:async()=>{throw Error('No external capture in synthetic acceptance.');},inspect:async()=>{throw Error('No external inspection in synthetic acceptance.');}});servers.push(server);server.listen(0,'127.0.0.1');await once(server,'listening');return 'http://127.0.0.1:'+server.address().port;};
 try{
  const origin=await start('original');
  const request=async(path,body,{account='local-default'}={})=>{const response=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json','x-esia-workspace':'local','x-esia-account':account},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});assert.ok(response.ok,path+': '+await response.clone().text());return response.headers.get('content-type')?.includes('json')?response.json():response.text();};
  assert.match(await request('/'),/Risk Lens/);
  for(const path of ['/local-workspace.js','/lib/workspace-contracts.js','/vendor/workspace-contracts/src/index.js','/schemas/engagement-exchange.schema.json'])assert.ok(await request(path));
  const foreign=await request('/api/storage-accounts',{name:'Synthetic other client',organization:'Authored example',dataOwner:'Synthetic owner'});
  let project=await request('/api/projects',{name:'Authored installation check',client:'Synthetic client',phase:'Due diligence',period:'2026'});
  const base='/api/projects/'+project.id;
  const command=async command=>project=await request(base+'/commands',{expectedRevision:project.revision,command});
  await command({type:'intake',mode:'managed',title:'Authored evidence',filename:'evidence.txt',mediaType:'text/plain',contentBase64:Buffer.from('Authored example: publish a dated response timetable.').toString('base64')});
  const version=project.resources[0].versions[0];
  await command({type:'evidence',versionId:version.id,locator:'Line 1',note:'Exact synthetic source inspected.'});
  await command({type:'assessment',framework:{authority:'Synthetic client',name:'Authored review protocol',edition:'2026 synthetic',clause:'1'},applicability:{decision:'applies',rationale:'Synthetic mandate',scope:'Due diligence',period:'2026'},conclusion:'gap',reviewer:'Synthetic practitioner',rationale:'Response dates are absent.',evidenceIds:[project.evidence[0].id]});
  await command({type:'action',assessmentId:project.assessments[0].id,description:'Provide dated response timetable',owner:'Synthetic client liaison',dueDate:'2027-01-31',status:'open',closureEvidence:'Dated timetable inspected against the authored criterion',reviewer:'Synthetic practitioner'});
  await command({type:'issue',title:'Authored installation report',reviewer:'Synthetic practitioner',presentation:{paperSize:'A4'}});
  const denied=await fetch(origin+base,{headers:{'x-esia-workspace':'local','x-esia-account':foreign.id},signal:AbortSignal.timeout(10000)});await denied.body?.cancel();assert.ok([403,404].includes(denied.status));
  const dossier=await request(base+'/export');
  const issued=await request(base+'/reports/'+project.reports[0].id+'?format=json');assert.equal(issued.summary.actions.open,1);
  const restoredOrigin=await start('restored');
  const restore=await fetch(restoredOrigin+'/api/storage-accounts/restore',{method:'POST',headers:{'content-type':'application/json','x-esia-workspace':'local'},body:JSON.stringify({package:dossier}),signal:AbortSignal.timeout(10000)});assert.ok(restore.ok,await restore.clone().text());const restored=await restore.json();
  const report=await fetch(restoredOrigin+base+'/reports/'+project.reports[0].id+'?format=json',{headers:{'x-esia-workspace':'local','x-esia-account':restored.account.id},signal:AbortSignal.timeout(10000)});assert.ok(report.ok);assert.deepEqual(await report.json(),issued);
  return{passed:true,syntheticOnly:true,manualAssessmentActionAndIssue:true,logicalAccountPartitionChecked:true,hostileMultiUserIsolationClaimed:false,exportRestoreIssuedReportPreserved:true,exactSourceSha256:version.sha256,externalCaptureCalls:0,modelCalls:0};
 }finally{for(const server of servers){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(directory,{recursive:true,force:true});}
}
if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1])console.log(JSON.stringify(await checkInstallation()));
