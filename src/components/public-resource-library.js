import {renderDemoResearchGuidance} from "./demo-research-guidance.js";
import {publicResourceCatalog} from '../lib/public-resource-catalog.js';
import {referenceSourceGroups,referenceSourceLabel} from '../lib/reference-metadata.js';
const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const human=value=>String(value||'').replaceAll('_',' ');
const official=value=>{try{const u=new URL(value);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const parameters={q:'referenceQuery',sourceCategory:'sourceGroup',institutionId:'refInstitution',topic:'refTopic',status:'refStatus',framework:'refFramework',jurisdiction:'refJurisdiction',asOf:'refDate',groupBy:'refGroupBy',scope:'refScope'};

/** Both views read only the reviewed public catalogue. Project metadata comes
 * from the owning shell's currently authorized projection, never the URL alone. */
export function mountPublicResourceLibrary(root,{view='practitioner',catalogUrl,fetchImpl=globalThis.fetch,invalidation,projectContext={choices:[],selection:null},navigate}={}){
  const doc=root.ownerDocument,win=doc.defaultView,controller=new win.AbortController(),{signal}=controller;
  const portal=view==='project'||view==='client',title=portal?'Project Resource Portal':'Practitioner Library',project=projectContext.selection;
  let raw,projection,page=1,selected='',filterSignature='';
  const address=new URL(win.location.href),values=Object.fromEntries(Object.entries(parameters).map(([field,param])=>[field,address.searchParams.get(param)||'']));
  values.groupBy=['sourceCategory','publisher','none'].includes(values.groupBy)?values.groupBy:'sourceCategory';
  values.scope=portal&&values.scope!=='all'?'project':'all';
  if(!referenceSourceGroups.some(([id])=>id===values.sourceCategory))values.sourceCategory='';
  const link=path=>{const url=new URL(path,win.location.href);if(address.searchParams.get('preview')==='demo')url.searchParams.set('preview','demo');if(address.searchParams.get('workspaceAccount'))url.searchParams.set('workspaceAccount',address.searchParams.get('workspaceAccount'));return url.pathname+url.search+url.hash;};
  const libraryHref=link('/library'+(project?'?'+new URLSearchParams({returnTo:project.href}):''));
  root.className='framework-workspace rl-root public-resource-library';
  root.innerHTML=`<header class="route-title"><div><p class="section-kicker">${h(portal?(project?.name||'Project references'):'Reference')}</p><h1>${title}</h1><p>${portal?'Find reference materials related to the project’s recorded standards, issues and institutional context.':'Find policies, legal references, good practice, standards and research by source group and exact edition.'}</p></div>${portal&&project?`<a class="secondary-action" href="${h(link(project.href))}">Back to Project</a>`:!portal?'<a class="secondary-action" href="http://127.0.0.1:4173/library" target="_blank" rel="noopener noreferrer">Manage on this computer</a>':''}</header>
  <nav class="public-library-views" aria-label="Reference views"><a href="${h(libraryHref)}"${!portal?' aria-current="page"':''}>Practitioner Library</a><a href="${h(project?.portalHref||link('/resource-portal'))}"${portal?' aria-current="page"':''}>Project Resource Portal</a></nav>
  ${portal?`<section class="reference-project-context"><label>Project<select data-reference-project><option value="">Choose a Project</option>${projectContext.choices.map(choice=>`<option value="${h(choice.id)}"${choice.id===project?.id?' selected':''}>${h(choice.name)}${choice.country?' · '+h(choice.country):''}</option>`).join('')}</select></label>${project?`<dl class="reference-project-summary"><div><dt>Country</dt><dd>${h(project.country||'Not recorded')}</dd></div><div><dt>Sector</dt><dd>${h(project.sector||'Not recorded')}</dd></div><div><dt>Recorded standards</dt><dd>${h(project.standardLabels?.join(' · ')||'No project standards recorded')}</dd></div><div><dt>Related issues</dt><dd>${h(project.topics?.map(human).join(' · ')||'No issue tags recorded')}</dd></div></dl><p class="section-note">Matches are reference suggestions. Confirm the edition and applicability in this project’s review.</p>`:`<p class="workspace-empty-row">${projectContext.unavailable?'The requested project is unavailable in this context. Choose a currently accessible project.':'Choose a project to see its related references.'}</p>`}</section>`:''}
  ${address.searchParams.get("preview")==="demo" && !portal ? renderDemoResearchGuidance() : ""}
  <section class="route-panel" data-reference-search-panel${portal&&!project?' hidden':''}><form data-public-library-search>
    <label>Search references<input name="q" type="search" placeholder="Title, publisher, issue, standard or edition" maxlength="2000" value="${h(values.q)}"></label>
    <div class="reference-primary-filters"><label>Source group<select name="sourceCategory"></select></label>${portal?`<label>Reference scope<select name="scope"><option value="project"${values.scope==='project'?' selected':''}>Related to this project</option><option value="all"${values.scope==='all'?' selected':''}>All library references</option></select></label>`:''}<label>Group results by<select name="groupBy"><option value="sourceCategory"${values.groupBy==='sourceCategory'?' selected':''}>Source group</option><option value="publisher"${values.groupBy==='publisher'?' selected':''}>Publisher</option><option value="none"${values.groupBy==='none'?' selected':''}>No grouping</option></select></label></div>
    <details class="public-library-filter-options"><summary>Publisher, framework, jurisdiction and edition filters</summary><div data-public-library-filters></div></details>
    <div class="route-title-actions"><button class="primary-action" type="submit">Search references</button><button class="secondary-action" type="reset">Clear filters</button></div>
  </form></section>
  <p role="status" aria-live="polite" data-public-library-status>Opening the reviewed public catalogue…</p><p class="section-note" data-reference-coverage></p>
  <div class="public-library-layout"><section aria-label="Reference results" data-public-library-results></section><aside aria-label="Publication details" data-public-library-detail></aside></div>`;
  const status=root.querySelector('[data-public-library-status]'),form=root.querySelector('[data-public-library-search]'),results=root.querySelector('[data-public-library-results]'),detail=root.querySelector('[data-public-library-detail]');
  function persist(){
    const url=new URL(win.location.href);
    for(const [field,param]of Object.entries(parameters)){const value=values[field];if(value&&!(field==='scope'&&value===(portal?'project':'all'))&&!(field==='groupBy'&&value==='sourceCategory'))url.searchParams.set(param,value);else url.searchParams.delete(param);}
    try{win.history.replaceState(win.history.state,'',url.pathname+url.search+url.hash);}catch{}
  }
  function optionHtml(items,current){return '<option value="">All</option>'+items.map(item=>`<option value="${h(item.value)}"${item.value===current?' selected':''}>${h(item.label||human(item.value))} (${item.count})</option>`).join('')+(current&&!items.some(item=>item.value===current)?`<option value="${h(current)}" selected>Selected filter (0 in this scope)</option>`:'');}
  function filterOptions(){
    const signature=JSON.stringify([values.scope,project?.id]);if(signature===filterSignature)return;filterSignature=signature;
    form.elements.sourceCategory.innerHTML=optionHtml(projection.facets.sourceCategories,values.sourceCategory);
    root.querySelector('[data-public-library-filters]').innerHTML=[['institutionId','Institution','institutions'],['topic','Issue / theme','topics'],['framework','Framework edition','frameworks'],['jurisdiction','Jurisdiction','jurisdictions'],['status','Edition status','statuses']].map(([name,label,facet])=>`<label>${label}<select name="${name}">${optionHtml(projection.facets[facet],values[name])}</select></label>`).join('')+`<label>Reference date, when effective dates are recorded<input type="date" name="asOf" value="${h(values.asOf)}"></label>`;
  }
  function details(){
    const item=selected&&projection.resources.find(row=>row.resourceVersionId===selected);
    root.dataset.referenceSelected=String(Boolean(item));
    if(!item){detail.innerHTML='<section class="route-panel"><h2>Publication context</h2><p>Select a reference to inspect its exact edition, matching context and recorded attributes.</p></section>';return;}
    const metadata=item.referenceMetadata,url=official(item.officialUrl);
    const fields=[['Source group',referenceSourceLabel(metadata.sourceCategory)],['Publisher',item.publisher||item.institution],['Edition',item.edition],['Status',human(item.status)],['Publication date',item.publicationDate],['Jurisdictions',metadata.jurisdictions.join(' · ')],['Effective period',[metadata.effectiveFrom,metadata.effectiveTo].filter(Boolean).join(' to ')],['Frameworks',metadata.frameworkReferences.map(ref=>[ref.frameworkId,ref.edition,ref.standardIds.join(', ')].filter(Boolean).join(' · ')).join('; ')],['Issues',item.topics.map(human).join(' · ')],['Lifecycle',item.lifecycleStages.map(human).join(' · ')],['Sectors',item.sectors.map(human).join(' · ')]];
    detail.innerHTML=`<section class="route-panel"><p class="section-kicker">Recorded edition</p><h2>${h(item.title)}</h2><p>${h(item.summary)}</p>${portal&&item.relevance.reasons.length?`<h3>Why this reference matches</h3><ul>${item.relevance.reasons.map(reason=>`<li>${h(reason)}</li>`).join('')}</ul>`:''}<dl class="public-library-metadata">${fields.map(([label,value])=>`<div><dt>${h(label)}</dt><dd>${h(value||'Not recorded')}</dd></div>`).join('')}</dl>${url?`<a class="secondary-action" href="${h(url)}" target="_blank" rel="noopener noreferrer">Read at the publisher</a>`:''}<p><a class="secondary-action" href="${h(link('/templates?'+new URLSearchParams({source:item.resourceVersionId})))}">Related interfaces in Template Studio</a></p><p class="section-note">Source links do not grant permission to copy, redistribute or process an original. Private originals and editorial history remain in their owning library.</p></section>`;
  }
  function row(item){return `<li><button type="button" data-public-resource="${h(item.resourceVersionId)}" aria-pressed="${item.resourceVersionId===selected}"><strong>${h(item.title)}</strong><span>${h(item.publisher||item.institution)} · ${h(item.edition)} · ${h(human(item.status))}</span><small>${h(item.topics.map(human).join(' · '))}</small>${portal&&item.relevance.reasons.length?`<small class="reference-match-reasons">${h(item.relevance.reasons.slice(0,2).join(' · '))}</small>`:''}</button></li>`;}
  function draw(){
    if(portal&&!project){status.textContent='Choose a project to open its reference portal.';results.replaceChildren();detail.replaceChildren();return;}
    const total=projection.total,pages=Math.max(1,Math.ceil(total/20));page=Math.max(1,Math.min(page,pages));const rows=projection.resources.slice((page-1)*20,page*20);
    status.textContent=portal?`${total} of ${projection.catalogTotal} publication editions · ${values.scope==='project'?'Related to':'Library browse from'} ${project.name}`:`${total} publication editions. Public reference metadata; choose the edition used by your assignment.`;
    root.querySelector('[data-reference-coverage]').textContent=portal&&values.scope==='project'&&!projection.coverage.countryLaw?`Country-law reference coverage awaits reviewed sources${project.country?' for '+project.country:''}.`:'';
    const groups=new Map();for(const item of rows){const key=values.groupBy==='publisher'?item.publisher:values.groupBy==='none'?'':item.referenceMetadata.sourceCategory;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
    const order=values.groupBy==='sourceCategory'?referenceSourceGroups.map(([id])=>id):[...groups.keys()].sort((a,b)=>a.localeCompare(b));
    results.innerHTML=total?order.filter(key=>groups.has(key)).map(key=>`<section class="reference-result-group" data-reference-group="${h(key)}">${key?`<h3>${h(values.groupBy==='sourceCategory'?referenceSourceLabel(key):key)}</h3>`:''}<ul class="public-library-list">${groups.get(key).map(row).join('')}</ul></section>`).join(''):'<p class="workspace-empty-row">No reviewed references match this selection. Adjust the filters or browse the Practitioner Library.</p>';
    if(pages>1)results.insertAdjacentHTML('beforeend',`<nav class="route-title-actions" aria-label="Publication result pages"><button type="button" class="secondary-action" data-library-page="-1"${page===1?' disabled':''}>Previous</button><span>Page ${page} of ${pages}</span><button type="button" class="secondary-action" data-library-page="1"${page===pages?' disabled':''}>Next</button></nav>`);
    details();
  }
  function apply({keepPage=false}={}){
    if(!raw)return;
    try{projection=publicResourceCatalog(raw,{query:values.q,filters:values,project,matchProject:portal&&values.scope==='project'});if(!keepPage){page=1;selected='';}filterOptions();persist();draw();}
    catch(error){status.textContent=error.message;}
  }
  function readValues(){for(const [key,value]of new win.FormData(form))values[key]=String(value);}
  form.addEventListener('submit',event=>{event.preventDefault();readValues();apply();},{signal});
  form.addEventListener('input',event=>{if(event.target.name==='q'){values.q=event.target.value;apply();}},{signal});
  form.addEventListener('change',event=>{if(event.target.name==='q')return;readValues();apply();},{signal});
  form.addEventListener('reset',event=>{event.preventDefault();for(const key of Object.keys(parameters))values[key]='';values.groupBy='sourceCategory';values.scope=portal?'project':'all';form.elements.q.value='';form.elements.groupBy.value='sourceCategory';if(form.elements.scope)form.elements.scope.value=values.scope;filterSignature='';apply();},{signal});
  root.addEventListener('click',event=>{const select=event.target.closest('[data-public-resource]'),next=event.target.closest('[data-library-page]');if(select){selected=select.dataset.publicResource;draw();[...results.querySelectorAll('[data-public-resource]')].find(button=>button.dataset.publicResource===selected)?.focus({preventScroll:true});}if(next){page+=Number(next.dataset.libraryPage);draw();}},{signal});
  root.querySelector('[data-reference-project]')?.addEventListener('change',event=>{const choice=projectContext.choices.find(choice=>choice.id===event.target.value);const target=choice?.portalHref||link('/resource-portal');if(navigate)navigate(target);else win.location.assign(target);},{signal});
  const ready=(async()=>{try{const response=await fetchImpl(catalogUrl,{signal,credentials:'omit'});if(!response.ok)throw Error('The public catalogue is unavailable.');raw=await response.json();if(signal.aborted)return;apply();}catch(error){if(!signal.aborted)status.textContent=error.message;}})();
  const dispose=()=>controller.abort();invalidation?.then(dispose);return {ready,dispose};
}
