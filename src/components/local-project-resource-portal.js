import {mountPublicResourceLibrary} from './public-resource-library.js';
import {publicReferenceFields} from '../lib/public-resource-catalog.js';
import {normalizeReferenceMetadata} from '../lib/reference-metadata.js';

// Only selected-account project metadata and the existing client-disclosure
// projection enter this view. Originals and private library review state do not.
export function mountLocalProjectResourcePortal(root,{fetchImpl=globalThis.fetch,invalidation,navigate}={}){
  const win=root.ownerDocument.defaultView,controller=new win.AbortController();let mounted;
  const query=new URLSearchParams(win.location.search),accountId=query.get('account')||'local-default';
  async function read(path){
    const response=await fetchImpl(path,{headers:{'X-ESIA-Workspace':'local','X-ESIA-Account':accountId},credentials:'omit',redirect:'error',cache:'no-store',signal:controller.signal});
    if(!response.ok)throw Error('The selected local project references are unavailable.');return response.json();
  }
  const projectHref=id=>'/?'+new URLSearchParams({account:accountId,project:id})+'#lw-overview';
  const portalHref=id=>'/resource-portal?'+new URLSearchParams({account:accountId,...(id?{project:id}:{})});
  const ready=(async()=>{try{
    root.textContent='Opening local project references…';
    const projects=await read('/api/projects');
    if(!Array.isArray(projects))throw Error('Choose an existing local project.');
    const choices=projects.map(project=>({id:project.id,name:project.name,href:projectHref(project.id),portalHref:portalHref(project.id)}));
    const selected=projects.find(project=>project.id===query.get('project'));let selection=null;
    if(selected){
      const engagements=await read('/api/engagements?'+new URLSearchParams({projectId:selected.id}));
      const frameworks=[...new Set((engagements.engagements||[]).filter(item=>item.projectId===selected.id).flatMap(item=>item.frameworkIds||[]))];
      selection={id:selected.id,name:selected.name,href:projectHref(selected.id),portalHref:portalHref(selected.id),country:'',sector:'',institutionIds:[],topics:[],standardLabels:frameworks,frameworkReferences:frameworks.map(frameworkId=>({frameworkId,edition:'',standardIds:[]})),basis:'authorized_local_engagement_metadata'};
    }
    if(controller.signal.aborted)return;
    mounted=mountPublicResourceLibrary(root,{view:'project',catalogUrl:'/api/resources?audience=client',projectContext:{choices,selection,unavailable:query.has('project')&&!selection},navigate,fetchImpl:async path=>{
      const source=await read(path);
      const resources=(source.resources||[]).map(row=>{
        const allowed=Object.fromEntries(publicReferenceFields.filter(key=>key!=='frameworks'&&key!=='referenceMetadata').map(key=>[key,row[key]]));
        return {...allowed,frameworks:(row.frameworks||[]).map(ref=>typeof ref==='string'?ref:[ref.frameworkId,ref.edition].filter(Boolean).join(' · ')),referenceMetadata:normalizeReferenceMetadata(row.referenceMetadata||{})};
      });
      return {ok:true,json:async()=>({format:'esia-public-resource-library-v1',resources})};
    }});
    await mounted.ready;
  }catch(error){if(!controller.signal.aborted)root.textContent=error.message;}})();
  const dispose=()=>{controller.abort();mounted?.dispose();};invalidation?.then(dispose);return {ready,dispose};
}
