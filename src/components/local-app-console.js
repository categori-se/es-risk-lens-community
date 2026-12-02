import {mountLocalWorkspaceSearch} from './local-workspace-search.js';
import {mountPortfolioFeatureSettings} from './portfolio-feature-settings.js';
import {createPreviewPortfolioClient,sessionPortfolioEnabled} from '../lib/portfolio-context-preview.js';
import {mountAppConsole} from './app-console.js';
import {createLocalAppConsoleAdapter} from '../lib/app-console-adapters.js';

/** Installation-wide shell control, outside the current route's rendered root. */
export function mountLocalAppConsole({document:doc=globalThis.document}={}){
  const host=doc.querySelector('[data-app-console-host]');if(!host)return {dispose(){}};
  const searchPanel=mountLocalWorkspaceSearch({document:doc});
  const consolePanel=mountAppConsole(host,{adapter:createLocalAppConsoleAdapter({window:doc.defaultView})});
  let featureMount,featureHost,featureKey='';const scope={mode:'local',actorId:'local-owner'};
  function feature(){const query=new URL(doc.defaultView.location.href).searchParams,accountId=doc.querySelector('[data-account-select]')?.value||query.get('returnAccount')||query.get('account')||'local-default';let storage;try{storage=doc.defaultView.sessionStorage;}catch{}for(const link of doc.querySelectorAll('[data-local-workspace-link=context]'))link.hidden=!sessionPortfolioEnabled(storage,scope,accountId);
    const next=doc.querySelector('[data-account-portfolio-settings]');if(next===featureHost&&accountId===featureKey)return;featureMount?.dispose();featureHost=next;featureKey=accountId;if(next){const api=createPreviewPortfolioClient({storage,scope,memberships:{accounts:[{id:accountId,owner:true}]}});featureMount=mountPortfolioFeatureSettings(next,{accountId,api,mode:'local'});}}
  const pathname=doc.defaultView.location.pathname;
  const accountRoot=/^\/@(?:local-default|[a-f0-9-]{36})$/i.test(pathname);
  const observer=accountRoot||['/','/local-workspace'].includes(pathname)?new doc.defaultView.MutationObserver(feature):null;
  observer?.observe(doc.querySelector('#local-workspace'),{childList:true,subtree:true});doc.addEventListener('esia-portfolio-feature',feature);feature();

  const click=event=>{
    for(const menu of doc.querySelectorAll('.local-navigation-menu[open]'))if(!menu.contains(event.target))menu.open=false;
    const link=event.target.closest('a[href]');if(link&&!event.defaultPrevented&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey&&!link.hasAttribute('download')&&(!link.target||link.target==='_self')&&link.href===doc.defaultView.location.href){event.preventDefault();link.closest('.local-navigation-menu')?.removeAttribute('open');}
    const launcher=event.target.closest('[data-app-console-launcher]');if(!launcher)return;const menu=launcher.closest('details');menu?.removeAttribute('open');menu?.querySelector('summary')?.focus();consolePanel.toggle();};
  const key=event=>{if(event.key!=='Escape')return;const menu=doc.querySelector('.local-navigation-menu[open]');if(menu){menu.open=false;menu.querySelector('summary')?.focus();event.preventDefault();}};
  const change=event=>{if(event.target.closest('#local-workspace'))void consolePanel.refreshContext?.();};
  const refresh=()=>void consolePanel.refreshContext?.();
  doc.addEventListener('click',click);doc.addEventListener('keydown',key);doc.addEventListener('change',change);doc.defaultView.addEventListener('popstate',refresh);
  return {dispose(){searchPanel.dispose();observer?.disconnect();featureMount?.dispose();doc.removeEventListener('esia-portfolio-feature',feature);doc.removeEventListener('click',click);doc.removeEventListener('keydown',key);doc.removeEventListener('change',change);doc.defaultView.removeEventListener('popstate',refresh);consolePanel.dispose();}};
}
