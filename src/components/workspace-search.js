import {searchWorkspaceItems} from '../lib/workspace-search-filter.js';
import {mountDocumentSearch} from './document-search.js';
const h=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export function mountWorkspaceSearch({document,getItems,navigate,shortcut=true,searchDocuments,searchLocalDocuments,canSearchDocuments=()=>true,getContextKey=()=>null}={}){
  let dialog,returnFocus,disposed=false,documentSearch,refreshSearch,ownerKey;
  const close=()=>{refreshSearch=null;ownerKey=null;documentSearch?.dispose();documentSearch=null;dialog?.remove();dialog=null;if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});returnFocus=null;};
  const open=()=>{
    if(disposed)return;close();const initial=getItems();if(!initial)return;const documentSearchEnabled=Boolean(searchDocuments&&canSearchDocuments());
    ownerKey=getContextKey();returnFocus=document.activeElement;dialog=document.createElement('dialog');dialog.className='workspace-search';dialog.setAttribute('aria-label','Search this account');
    dialog.innerHTML='<form method="dialog"><label>Search this account<input type="search" data-workspace-search-query autocomplete="off" maxlength="300" placeholder="Project or account action"></label><button type="button" data-workspace-search-close aria-label="Close search">Close</button></form><p>Search projects, actions and available work areas in the selected account.'+(documentSearchEnabled?' Open document search below to search file metadata across accessible accounts.':' No source documents are searched.')+'</p><p data-workspace-search-status role="status"></p><ul data-workspace-search-results></ul>';
    document.body.append(dialog);const input=dialog.querySelector('input'),results=dialog.querySelector('ul');let shown=[];
    if(documentSearchEnabled){const host=document.createElement('section');host.dataset.workspaceDocumentSearch='';dialog.append(host);documentSearch=mountDocumentSearch(host,{search:searchDocuments,searchLocal:searchLocalDocuments,assertCurrent:()=>{if(!getItems()||!canSearchDocuments()||getContextKey()!==ownerKey)throw Error('The current workspace access changed.');},navigate:path=>{close();navigate(path);}});}
    const render=()=>{
      const items=getItems();if(!items){close();return;}
      shown=searchWorkspaceItems(items,input.value);results.innerHTML=shown.map(item=>`<li><a href="${h(item.href)}" data-workspace-search-item="${h(item.id)}"><strong>${h(item.label)}</strong><span>${h(item.kind)}${item.detail?` · ${h(item.detail)}`:''}</span></a></li>`).join('');dialog.querySelector('[role=status]').textContent=shown.length?`${shown.length} results. Use Down to select; Enter opens the result.`:'No matching entities or actions in this scope.';
    };
    refreshSearch=render;
    input.addEventListener('input',render);dialog.querySelector('[data-workspace-search-close]').addEventListener('click',close);
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    dialog.addEventListener('click',event=>{
      const link=event.target.closest('[data-workspace-search-item]');if(!link)return;
      const item=getItems()?.find(item=>item.id===link.dataset.workspaceSearchItem&&item.href===link.getAttribute('href'));
      if(!item){event.preventDefault();render();return;}
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();
      close();navigate(item.href);
    });
    dialog.addEventListener('submit',event=>event.preventDefault());
    dialog.addEventListener('keydown',event=>{
      if(event.target.closest('[data-workspace-document-search]')&&!['Escape','Tab'].includes(event.key))return;
      const links=[...results.querySelectorAll('a')],index=links.indexOf(document.activeElement);
      if(event.key==='Escape'){event.preventDefault();close();}
      else if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(links.length)links[index<0?(event.key==='ArrowDown'?0:links.length-1):(index+(event.key==='ArrowDown'?1:-1)+links.length)%links.length].focus();}
      else if(event.key==='Enter'&&event.target===input){event.preventDefault();links[0]?.click();}
      else if(event.key==='Tab'){const controls=[...dialog.querySelectorAll('input,button,select,textarea,summary,a')].filter(node=>!node.hidden&&!node.disabled&&!node.closest('details:not([open])')||node.tagName==='SUMMARY'),at=controls.indexOf(document.activeElement);if(event.shiftKey&&at===0){event.preventDefault();controls.at(-1)?.focus();}else if(!event.shiftKey&&at===controls.length-1){event.preventDefault();input.focus();}}
    });
    render();if(!dialog)return;if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');input.focus();
  };
  const keydown=event=>{if((event.ctrlKey||event.metaKey)&&!event.altKey&&event.key.toLowerCase()==='k'){event.preventDefault();open();}};
  if(shortcut)document.addEventListener('keydown',keydown);
  return {open,close,refreshContext(){if(dialog){if(getContextKey()!==ownerKey||!getItems())close();else refreshSearch?.();}},dispose(){disposed=true;close();document.removeEventListener('keydown',keydown);}};
}
