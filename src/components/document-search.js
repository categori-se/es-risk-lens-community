import {documentSearchFilters} from '../lib/document-search.js';
import {documentAttributeFields,documentAttributeVocabulary} from '../lib/document-attributes.js';
import {documentContext} from '../lib/document-context.js';
import {renderDocumentContextTags} from './document-context.js';

const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mountDocumentSearch(root,{search,assertCurrent=()=>{},navigate}={}) {
  let disposed=false,busy=false,sequence=0,controller,next=null,filters={},rows=[];
  root.innerHTML=`<details><summary>Search documents across accessible accounts</summary><p>Find related documents by purpose, role, geography, sector or theme. Results use document metadata. Use Next batch to continue.</p><form data-document-search-form><label>Text<input type="search" name="q" maxlength="300"></label><div class="si-fields">${Object.entries(documentSearchFilters).map(([key,field])=>`<label>${h(documentAttributeFields[field])}${documentAttributeVocabulary[field]?`<select name="${key}"><option value="">Any</option>${documentAttributeVocabulary[field].map(([value,label])=>`<option value="${h(value)}">${h(label)}</option>`).join('')}</select>`:`<input name="${key}" maxlength="160">`}</label>`).join('')}</div><button type="submit">Search documents</button></form><p data-document-search-status role="status"></p><div data-document-search-results></div><button type="button" data-document-search-next hidden>Next batch</button></details>`;
  const form=root.querySelector('form'),status=root.querySelector('[role=status]'),results=root.querySelector('[data-document-search-results]'),nextButton=root.querySelector('[data-document-search-next]');
  const clear=()=>{rows=[];results.replaceChildren();next=null;nextButton.hidden=true;};
  async function run(continuation=false){
    if(busy||disposed)return;try{assertCurrent();}catch{clear();return;}
    if(!continuation){const data=new root.ownerDocument.defaultView.FormData(form);filters=Object.fromEntries([...data].map(([key,value])=>[key,String(value).trim()]).filter(([,value])=>value));clear();}
    busy=true;const epoch=++sequence;controller=new AbortController();status.textContent='Searching a metadata batch…';for(const button of root.querySelectorAll('button'))button.disabled=true;
    try{
      const page=await search({...filters,...(continuation&&next?{after:next}:{})},{signal:controller.signal});if(disposed||epoch!==sequence)return;assertCurrent();
      if(!Array.isArray(page.results)||page.scope!=='currently_authorized_projects'||page.searchMethod!=='registered_metadata_only')throw Error('The document search scope could not be verified.');
      // Replace each bounded page: old authorized metadata is never a global cache.
      rows=page.results;results.innerHTML=rows.map(({artifact,project})=>{
        const metadata={...artifact.original_metadata,...artifact.source_metadata},url='/project?'+new URLSearchParams({id:project.project_id,workspaceAccount:project.account_id,document:artifact.artifact_id})+'#documents';
        return `<article class="repository-document-row"><a data-document-search-result href="${h(url)}">${h(metadata.title||artifact.filename)}</a><p>${h(project.name)} · ${h(project.account_name||'Project account')}${project.country?' · '+h(project.country):''}</p>${renderDocumentContextTags(documentContext(metadata,{record:artifact,project}),{limit:8})}</article>`;
      }).join('');next=page.next_cursor;nextButton.hidden=!next;status.textContent=`${rows.length} matching documents in this batch. ${next?'More project files remain; continue with Next batch.':'This search pass is complete.'}`;status.setAttribute('role','status');status.scrollIntoView?.({block:'nearest'});
    }catch(error){if(disposed||epoch!==sequence)return;clear();status.textContent=error.message||'Document search could not be completed.';status.setAttribute('role','alert');}
    finally{if(!disposed&&epoch===sequence){busy=false;for(const button of root.querySelectorAll('button'))button.disabled=false;}}
  }
  const submit=event=>{event.preventDefault();void run();},click=event=>{
    if(event.target.closest('[data-document-search-next]'))void run(true);
    const link=event.target.closest('[data-document-search-result]');if(!link)return;
    try{assertCurrent();}catch{event.preventDefault();clear();return;}
    if(navigate&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();navigate(link.getAttribute('href'));}
  };
  form.addEventListener('submit',submit);root.addEventListener('click',click);
  return {dispose(){disposed=true;sequence++;controller?.abort();clear();form.removeEventListener('submit',submit);root.removeEventListener('click',click);root.replaceChildren();}};
}
