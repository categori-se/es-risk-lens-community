import {appStylesheetId,applyAppStylesheet} from '../lib/app-stylesheets.js';

const accounts='[data-account-select],[data-engagement-account],[data-files-account],[data-ts-account]';
const histories=new WeakMap();
function observeHistory(view,notify){
 let shared=histories.get(view.history);
 if(!shared){shared={listeners:new Set(),methods:[]};for(const name of ['pushState','replaceState']){const original=view.history[name],wrapper=function(...args){const result=original.apply(this,args);for(const listener of shared.listeners)listener();return result;};view.history[name]=wrapper;shared.methods.push({name,original,wrapper});}histories.set(view.history,shared);}
 shared.listeners.add(notify);return()=>{shared.listeners.delete(notify);if(!shared.listeners.size){for(const{name,original,wrapper}of shared.methods)if(view.history[name]===wrapper)view.history[name]=original;histories.delete(view.history);}};
}

/** Local shell presentation only. Account selection remains the owning app's
 * responsibility; stylesheet responses never establish account authority. */
export function mountLocalAppStyles(root,{request,selectedAccount,appId='risk-lens',onError=()=>{}}={}){
 if(!root?.ownerDocument?.defaultView||!root.parentNode)throw TypeError('Choose a mounted local app root.');
 appStylesheetId(appId);const view=root.ownerDocument.defaultView;
 let disposed=false,epoch=0,account=null,pending=null,abort=null,applied=null,scheduled=false,selection=null;
 const queryAccount=()=>new URL(view.location.href).searchParams.get('account')||'local-default';
 const readAccount=selectedAccount||(()=>{
  const control=root.querySelector(accounts);
  if(control?.value){selection=null;return control.value;}
  // Some views remove their selector while loading another account. The old
  // URL is not confirmation that the old account is still being displayed.
  if(selection&&selection.requested!==selection.before&&queryAccount()===selection.url)return null;
  return queryAccount();
 });
 const remote=request||(async(path,{accountId,signal})=>{
  const response=await (view.fetch?.bind(view)||globalThis.fetch)(path,{headers:{'X-ESIA-Workspace':'local','X-ESIA-Account':accountId},credentials:'omit',cache:'no-store',redirect:'error',signal});
  if(!response.ok)throw Object.assign(Error('App styles are unavailable for this account.'),{status:response.status});return response.json();
 });
 const clear=()=>{epoch++;abort?.abort();abort=null;applied?.dispose();applied=null;pending=null;};
 async function refresh({force=false}={}){
  if(disposed)return;
  let next;try{next=readAccount();if(next!==null)appStylesheetId(next,'Account');}catch(error){clear();account=null;onError(error);return;}
  if(next===account&&!force)return pending;
  clear();account=next;if(next===null)return;
  const token=epoch,controller=new (view.AbortController||globalThis.AbortController)();abort=controller;
  const current=()=>{if(disposed||token!==epoch)return false;try{return readAccount()===next;}catch{return false;}};
  pending=(async()=>{try{
   const active=await remote(`/api/accounts/${encodeURIComponent(next)}/apps/${encodeURIComponent(appId)}/stylesheets/active`,{accountId:next,signal:controller.signal});
   if(!current())return;
   if(active?.accountId!==next||active.appId!==appId||!Number.isSafeInteger(active.revision)||active.revision<0)throw Error('The stylesheet response changed its exact account or app.');
   applied=applyAppStylesheet(root,active);
  }catch(error){if(current()){applied?.dispose();applied=null;onError(error);}}
  finally{if(!disposed&&token===epoch){pending=null;abort=null;}}})();
  return pending;
 }
 const schedule=()=>{if(disposed||scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;if(!disposed)void refresh();});};
 const change=event=>{if(!event.target.matches?.(accounts))return;selection={requested:event.target.value,before:account||queryAccount(),url:queryAccount()};schedule();};
 const containsAccount=node=>node.nodeType===1&&(node.matches?.(accounts)||node.querySelector?.(accounts));
 const observer=new view.MutationObserver(records=>{if(records.some(record=>record.type==='attributes'?(record.target.matches?.(accounts)||record.target.parentElement?.matches?.(accounts)):record.target.matches?.(accounts)||[...record.addedNodes,...record.removedNodes].some(containsAccount)))schedule();});
 observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['value','selected']});
 const unobserveHistory=observeHistory(view,schedule);
 root.addEventListener('change',change,true);view.addEventListener('popstate',schedule);view.addEventListener('hashchange',schedule);
 function dispose(){if(disposed)return;disposed=true;clear();observer.disconnect();unobserveHistory();root.removeEventListener('change',change,true);view.removeEventListener('popstate',schedule);view.removeEventListener('hashchange',schedule);view.removeEventListener('pagehide',dispose);}
 view.addEventListener('pagehide',dispose);
 return {ready:refresh(),refresh,dispose};
}
