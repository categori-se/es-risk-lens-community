import {mountWorkspaceSearch} from './workspace-search.js';
import {localWorkspaceLinks} from '../lib/local-navigation.js';

/** Search only metadata returned for the currently selected local account. */
export function mountLocalWorkspaceSearch({document:doc=globalThis.document,fetchImpl=globalThis.fetch}={}){
 const view=doc.defaultView;let disposed=false,controller,sequence=0,index=[],indexAccount='';
 const account=()=>['[data-account-select]','[data-ts-account]','[data-studio-account]','[data-notebook-account]'].map(selector=>doc.querySelector(selector)?.value).find(Boolean)||new URL(view.location.href).searchParams.get('returnAccount')||new URL(view.location.href).searchParams.get('account')||'local-default';
 const search=mountWorkspaceSearch({document:doc,shortcut:false,getItems:()=>!disposed&&indexAccount===account()?index:null,navigate:href=>view.location.assign(href)});
 async function open(){
  controller?.abort();search.close();const selected=account(),epoch=++sequence;controller=new view.AbortController();const launchers=doc.querySelectorAll('[data-workspace-search-launcher]');for(const button of launchers)button.setAttribute('aria-busy','true');
  try{
   const response=await fetchImpl('/api/projects',{headers:{'X-ESIA-Workspace':'local','X-ESIA-Account':selected},credentials:'omit',cache:'no-store',signal:controller.signal});
   if(!response.ok)throw Error('Local project search is unavailable.');const projects=await response.json();if(disposed||epoch!==sequence||account()!==selected)return;
   if(!Array.isArray(projects)||projects.some(row=>typeof row.id!=='string'||typeof row.name!=='string'||row.accountId!==selected))throw Error('Local project search returned a different account context.');
   const address=new URL(view.location.href),links=localWorkspaceLinks({accountId:selected,projectId:address.searchParams.get('project'),webHref:address.searchParams.get('web')});
   index=[...projects.slice(0,500).map(row=>({id:'project:'+row.id,kind:'Project',label:row.name,detail:row.client||'',href:localWorkspaceLinks({accountId:selected,projectId:row.id,webHref:address.searchParams.get('web')}).project})),...[['projects','Workspaces'],['accountFiles','Files'],['notebooks','Notebooks'],['templates','Template Studio'],['publications','Publication Studio'],['library','Practitioner Library'],['resourcePortal','Project Resource Portal'],['lifecycle','Project lifecycle'],['reporting','E&S oversight'],['settings','Account settings']].map(([key,label])=>({id:'action:'+key,kind:'Action',label,detail:'Local workspace',href:links[key]}))];indexAccount=selected;doc.querySelector('[data-local-search-error]')?.remove();search.open();
  }catch(error){if(disposed||epoch!==sequence||error.name==='AbortError')return;const message=doc.createElement('p');message.dataset.localSearchError='';message.setAttribute('role','alert');message.textContent=error.message;doc.querySelector('[data-local-search-error]')?.remove();doc.querySelector('.local-app-header')?.after(message);}
  finally{if(epoch===sequence)for(const button of launchers)button.removeAttribute('aria-busy');}
 }
 const click=event=>{if(event.target.closest('[data-workspace-search-launcher]'))void open();};
 const key=event=>{if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='k'){event.preventDefault();void open();}};
 doc.addEventListener('click',click);doc.addEventListener('keydown',key);
 return {open,dispose(){disposed=true;sequence++;controller?.abort();search.dispose();doc.removeEventListener('click',click);doc.removeEventListener('keydown',key);}};
}
