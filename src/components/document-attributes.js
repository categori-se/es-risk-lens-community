import {documentAttributeFields, documentAttributeVocabulary, documentAttributeLabel, normalizeDocumentAttributes, readDocumentAttributeFields} from '../lib/document-attributes.js';

const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function documentAttributeInputs(attributes,{idPrefix='document-attributes'}={}) {
  return Object.entries(documentAttributeFields).map(([field,label])=>{
    const choices=documentAttributeVocabulary[field]||[],id=`${idPrefix}-${field}`;
    return `<div class="dc-attribute-field"><label><span>${h(label)} (one per line)</span><textarea name="attributes_${field}" rows="2" maxlength="5000" aria-describedby="${h(id)}">${h((attributes?.[field]||[]).map(value=>documentAttributeLabel(field,value)).join('\n'))}</textarea></label>${choices.length?`<div class="dc-attribute-choice"><select data-document-attribute-choice="${field}" aria-label="Choose ${h(label.toLowerCase())}"><option value="">Choose a label</option>${choices.map(([value,label,...aliases])=>`<option value="${h(value)}">${h(label)}${aliases.length?' ('+h(aliases.join(', '))+')':''}</option>`).join('')}</select><button type="button" data-document-attribute-add="${field}">Add</button></div>`:''}<small id="${h(id)}">Edit or remove lines to adjust assignments. Additional labels are allowed.</small></div>`;
  }).join('');
}
export function addDocumentAttributeChoice(event){
  const button=event.target.closest('[data-document-attribute-add]');if(!button)return false;
  const field=button.dataset.documentAttributeAdd,host=button.closest('.dc-attribute-field'),select=host?.querySelector('select'),input=host?.querySelector('textarea');
  if(input&&select?.value){const label=documentAttributeLabel(field,select.value),lines=input.value.split(/\r?\n/).map(value=>value.trim()).filter(Boolean);if(!lines.includes(label))lines.push(label);input.value=lines.join('\n');select.value='';input.dispatchEvent(new input.ownerDocument.defaultView.Event('input',{bubbles:true}));input.focus();}return true;
}
export function documentAttributeEditorMarkup(attributes,options={}) {
  return `<details class="si-wide" data-document-attributes><summary>Document purposes, roles and E&S attributes</summary><p>Use separate purposes, author roles and monitoring roles. Record independence only when supported by the source. These attributes support discovery; they do not change source ownership, access, reuse rights or assessment findings.</p><div class="si-fields">${documentAttributeInputs(attributes,options)}</div></details>`;
}

// Uses the current authorized directory record. Opening this editor never reads S3.
export function mountDocumentAttributes(root,{artifact,api,canEdit=false,assertCurrent=()=>{},onSaved=()=>{}}={}) {
  let disposed=false,busy=false,controller;
  const current=()=>{assertCurrent();if(disposed)throw Error('The selected document changed.');};
  function render(message='',error=false) {
    root.innerHTML=`<details data-document-attributes><summary>Document purposes, roles and E&S attributes</summary><p>Assignments describe this exact original. They do not change document custody, sharing, source rights or review findings.</p>${canEdit?`<form data-document-attributes-form><div class="si-fields">${documentAttributeInputs(artifact.document_attributes,{idPrefix:artifact.artifact_id})}</div><label>Reason / source used for this correction<textarea name="note" required maxlength="2000" rows="2"></textarea></label><button type="submit"${busy?' disabled':''}>Save document attributes</button></form>`:`<dl>${Object.keys(documentAttributeFields).filter(field=>artifact.document_attributes?.[field]?.length).map(field=>`<dt>${h(documentAttributeFields[field])}</dt><dd>${h(artifact.document_attributes[field].map(value=>documentAttributeLabel(field,value)).join(' · '))}</dd>`).join('')||'<dd>No attributes assigned yet.</dd>'}</dl>`}<p role="${error?'alert':'status'}">${h(message)}</p></details>`;
    if(message)root.querySelector('details').open=true;
  }
  async function save(event) {
    const form=event.target.closest('[data-document-attributes-form]');if(!form)return;event.preventDefault();if(busy)return;
    try{
      current();const data=new root.ownerDocument.defaultView.FormData(form),attributes=readDocumentAttributeFields(name=>data.has(name)?String(data.get(name)):undefined),note=String(data.get('note')||'').trim();
      normalizeDocumentAttributes(attributes);if(!note)throw Error('Record the reason or source used for this correction.');
      busy=true;form.querySelector('button').disabled=true;controller=new AbortController();
      const value=await api.updateDocumentAttributes(artifact.artifact_id,{expected_revision:artifact.revision,project_id:artifact.project_id,attributes,note},{signal:controller.signal});current();
      if(value.artifact?.artifact_id!==artifact.artifact_id||value.artifact.account_id!==artifact.account_id||value.artifact.project_id!==artifact.project_id)throw Error('The saved attributes differ from the selected document.');
      Object.assign(artifact,value.artifact);busy=false;render('Document attributes saved with revision history.');onSaved(artifact);
    }catch(error){if(disposed)return;try{current();}catch{root.replaceChildren();return;}busy=false;form.querySelector('button').disabled=false;const status=root.querySelector('[role]');status.setAttribute('role','alert');status.textContent=error.message;}
  }
  root.addEventListener('submit',save);root.addEventListener('click',addDocumentAttributeChoice);render();
  return {dispose(){disposed=true;controller?.abort();root.removeEventListener('submit',save);root.removeEventListener('click',addDocumentAttributeChoice);root.replaceChildren();}};
}
