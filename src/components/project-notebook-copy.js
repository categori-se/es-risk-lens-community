const h=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

/** A selected saved note becomes an independent, unreviewed document. The
 * owning workspace supplies its visible destinations and guarded transport. */
export function mountProjectNotebookCopy(root,{getSaved,getDraft,getDestinations,loadTarget,copy}={}){
  let disposed=false,pending=false,targets=[],selected=null,receipt=null,generation=0;
  root.innerHTML='<details><summary>Copy saved note to an institution project</summary><p>This creates one independent working-research document. Later edits or deletion of the private note do not change the copy. Source files and their access permissions stay separate.</p><button type="button" data-note-copy-destinations>Choose destination</button><div data-note-copy-choices></div><p role="status" data-note-copy-status></p></details>';
  const status=(message,error=false)=>{if(disposed)return;const node=root.querySelector('[data-note-copy-status]');node.textContent=message;node.setAttribute('role',error?'alert':'status');};
  const controls=()=>{if(disposed)return;for(const node of root.querySelectorAll('button,select,input'))node.disabled=pending;};
  const current=epoch=>!disposed&&generation===epoch;
  async function choose(){
    if(pending||disposed)return;pending=true;controls();const epoch=++generation;
    try{
      const saved=getSaved();if(!saved?.note)throw Error('Save this private notebook entry before copying it.');
      const values=await getDestinations();if(!current(epoch))return;
      targets=Array.isArray(values)?values:[];selected=null;receipt=null;
      root.querySelector('[data-note-copy-choices]').innerHTML=targets.length?`<label>Destination institution and project<select data-note-copy-target><option value="">Choose a destination</option>${targets.map((target,index)=>`<option value="${index}">${h(target.accountName)} · ${h(target.projectName)}</option>`).join('')}</select></label><p data-note-copy-audience></p><label><input type="checkbox" data-note-copy-ack> I reviewed this destination and audience.</label><button type="button" data-note-copy-save>Copy this saved note</button>`:'<p>No associated institution project is available. Link the correct canonical project in its account before copying research.</p>';
      status('Choose the institution project that should receive this saved note.');
    }catch(error){if(current(epoch))status(error.message,true);}finally{if(current(epoch)){pending=false;controls();}}
  }
  async function select(){
    const value=root.querySelector('[data-note-copy-target]').value,epoch=++generation;selected=null;receipt=null;
    root.querySelector('[data-note-copy-ack]').checked=false;root.querySelector('[data-note-copy-audience]').textContent='';
    if(value==='')return;const target=targets[Number(value)];if(!target)return;
    pending=true;controls();
    try{
      const project=await loadTarget(target);if(!current(epoch))return;
      if(project?.id!==target.projectId||!Number.isSafeInteger(project.revision)||project.revision<1)throw Error('The destination project changed. Choose it again.');
      selected={...target,expectedRevision:project.revision,projectName:project.name};
      root.querySelector('[data-note-copy-audience]').textContent=`Audience: records in ${target.accountName} / ${project.name} on this computer. This does not deliver the note to hosted users or grant access to cited sources.`;
      status('The destination is ready. Review its audience before copying.');
    }catch(error){if(current(epoch))status(error.message,true);}finally{if(current(epoch)){pending=false;controls();}}
  }
  async function persist(){
    if(pending||disposed)return;
    try{
      if(!selected)throw Error('Choose an available destination first.');
      if(!root.querySelector('[data-note-copy-ack]').checked)throw Error('Review and acknowledge the destination audience first.');
      const saved=getSaved(),draft=getDraft();if(!saved?.note||!same(saved.note,draft))throw Error('Save the notebook changes before copying this note. The copy uses its saved revision.');
      const target={...selected};pending=true;controls();const epoch=++generation;
      const result=await copy({noteId:saved.note.id,noteRevision:saved.note.revision,expectedProfileRevision:saved.profileRevision,target:{accountId:target.accountId,projectId:target.projectId,expectedRevision:target.expectedRevision},audienceAcknowledged:true});
      if(!current(epoch))return;
      if(result?.format!=='esia-research-note-copy-receipt'||result.source?.noteId!==saved.note.id||result.source?.noteRevision!==saved.note.revision||result.target?.accountId!==target.accountId||result.target?.projectId!==target.projectId||!Number.isSafeInteger(result.target?.projectRevision)||!/^[a-f0-9]{64}$/.test(result.copy?.sha256||''))throw Error('The copy receipt did not match this saved note and destination. Refresh the destination register before retrying.');
      receipt=result;selected.expectedRevision=result.target.projectRevision;
      // Build the link from the selected scope, never an arbitrary returned URL.
      const href='/?'+new URLSearchParams({account:target.selectorId,project:target.projectId})+'#lw-documents';
      status(result.created?'An independent, unreviewed research copy was saved in the selected institution project.':'This exact saved-note copy already exists in the selected institution project.');
      const link=root.ownerDocument.createElement('a');link.href=href;link.textContent='Open destination document register';root.querySelector('[data-note-copy-status]').append(' ',link);
      const digest=root.ownerDocument.createElement('small');digest.textContent=` SHA-256: ${result.copy.sha256}`;root.querySelector('[data-note-copy-status]').append(digest);
    }catch(error){status(error.message,true);}finally{pending=false;controls();}
  }
  const click=event=>{const button=event.target.closest('button');if(!button||!root.contains(button))return;event.preventDefault();event.stopPropagation();if(button.hasAttribute('data-note-copy-destinations'))void choose();else if(button.hasAttribute('data-note-copy-save'))void persist();};
  const change=event=>{if(event.target.matches('[data-note-copy-target]'))void select();};
  root.addEventListener('click',click);root.addEventListener('change',change);
  return{dispose(){disposed=true;generation++;root.removeEventListener('click',click);root.removeEventListener('change',change);},getReceipt(){return receipt;}};
}
