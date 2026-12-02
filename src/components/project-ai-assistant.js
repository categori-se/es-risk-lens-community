import {createProjectAiSettings} from './project-ai-agent-settings.js';
import {createCorpusLocalEvaluationUi} from './corpus-local-evaluation.js';
import {ES_AI_SKILLS, ES_AI_EXECUTION_PROFILES, ES_AI_ASSISTANT_PROFILES} from '../lib/es-ai-skills.js';

const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(items,value)=>items.map(item=>`<option value="${h(item.id)}"${item.id===value?' selected':''}>${h(item.name||item.label||item.purpose||item.id)}</option>`).join('');
const reviewWorkspaces = [
  {id:'evidence', label:'Evidence'},
  {id:'due-diligence', label:'Due diligence', tasks:['es.due-diligence.gap-review','es.ifc.standard-gap-review','es.ps5.gap-review']},
  {id:'clearance', label:'ESMS & clearance', tasks:['es.esms.clearance-brief']},
  {id:'esap', label:'ESAP', tasks:['es.esap.plan-coverage','es.esap.action-drafting']},
  {id:'monitoring', label:'Monitoring', tasks:['es.monitoring.loan-conditions','es.monitoring.compliance-gaps','es.monitoring.evidence-sufficiency']}
];
const taskPrompts = {
  'es.due-diligence.gap-review':'Assess the selected due-diligence requirements against the retained ESIA and related evidence. Identify substantive gaps, contradictory evidence and what still needs review.',
  'es.ifc.standard-gap-review':'Review the selected Performance Standard criterion by criterion. Record applicability questions, gaps in assessment or mitigation, and further evidence needed.',
  'es.ps5.gap-review':'Review land acquisition, displacement and livelihood restoration against the selected PS5 requirements. Cite commitments and evidence of outcomes separately.',
  'es.esms.clearance-brief':'Draft the due-diligence briefing. Review the client’s management system design, operating evidence and capacity to deliver mitigation. Identify unresolved risks, proposed conditions and decisions for the reviewer.',
  'es.esap.plan-coverage':'Match the selected due-diligence findings to existing ESAP actions. Identify gaps in coverage and propose corrective actions with a test for closure.',
  'es.esap.action-drafting':'Propose evidence-linked corrective actions for the selected findings, with responsible parties, timing, deliverables and verification criteria.',
  'es.monitoring.loan-conditions':'Review the selected financing conditions for the reporting period. Cite each clause, amendment and dated evidence for its status. Identify missing or later evidence.',
  'es.monitoring.compliance-gaps':'Review the selected monitoring reports and requirements. Identify observed deficiencies, contradictory evidence, and criteria that still require verification.',
  'es.monitoring.evidence-sufficiency':'Test whether the monitoring reports provide timely, comparable and sufficiently complete evidence for the selected requirements. Identify follow-up evidence or sampling needed.'
};
const taskCatalog = [{id:'conversation',label:'Ask about selected evidence'},...ES_AI_SKILLS];
const skillFor = id => taskCatalog.find(item=>item.id===id);
const workspaceFor = id => reviewWorkspaces.find(item=>item.id===id) || reviewWorkspaces[0];
const ifcStandardReview = 'es.ifc.standard-gap-review';
const loanConditionReview = 'es.monitoring.loan-conditions';
const ifcStandards = ['Environmental and social risks and impacts','Labor and working conditions','Resource efficiency and pollution prevention','Community health, safety and security','Land acquisition and involuntary resettlement','Biodiversity and living natural resources','Indigenous Peoples','Cultural heritage']
  .map((label,index)=>({id:`PS${index+1}`,label:`PS${index+1} · ${label}`}));
const engagementTabs = {'due-diligence':'matrix',clearance:'outputs',esap:'actions',monitoring:'monitoring'};

/** The same task and review presentation is used for every configured provider. */
export function mountProjectAiAssistant(root,{request:provided,context={}}={}) {
  const doc=root.ownerDocument,win=doc.defaultView,params=new URL(win.location.href).searchParams;
  const initialWorkspace=workspaceFor(params.get('workflow'));
  const state={identity:context.identityId||params.get('identity')||'',account:context.accountId||params.get('account')||'local-default',project:context.projectId||params.get('project')||'',engagement:context.engagementId||params.get('engagement')||'',actor:params.get('actor')||'',accounts:[],projects:[],projectRecord:null,engagements:[],engagementRecord:null,description:{routes:[]},runs:[],current:null,profile:'local-only',assistant:'project-assistant',skill:initialWorkspace.tasks?.[0]||'conversation',route:'',question:'',filters:{},versions:[],resourceVersions:[],estimate:null,busy:false,message:'Opening the project assistant…',error:false,preview:null,
    workflow:initialWorkspace.id,reviewCycleId:'',legalVersionId:''};
  if(state.identity){state.account='';state.project='';state.engagement='';state.actor='';}
  const reviewDrafts = new Map();
  let disposed=false,epoch=0,initialCycleId=params.get('reviewCycleId')||'';
  const request=provided|| (async(path,{method='GET',body}={})=>{const response=await win.fetch(path,{method,headers:{'X-ESIA-Workspace':'local',...(!state.identity?{'X-ESIA-Account':state.account}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const data=await response.json();if(!response.ok)throw Error(data.error||data.message||'This operation could not be completed.');return data;});
  const query=()=>new URLSearchParams(state.identity?{identity:state.identity}:{account:state.account,project:state.project,...(state.engagement?{engagement:state.engagement}:{}),...(state.actor?{actor:state.actor}:{})}).toString();
  const api=(operation='',body)=>request(`/api/project-ai${operation?'/' + operation:''}?${query()}`,body===undefined?{}:{method:'POST',body});
  const working=()=>{const form=root.querySelector('[data-ai-task]');if(form){state.question=form.elements.question.value;state.skill=form.elements.skillId.value;state.route=form.elements.routeId.value;state.profile=form.elements.executionProfile.value;state.assistant=form.elements.assistantProfile.value;state.versions=[...form.querySelectorAll('[name=versionId]:checked')].map(el=>el.value);state.resourceVersions=[...form.querySelectorAll('[name=resourceVersionId]:checked')].map(el=>el.value);state.filters=Object.fromEntries(['collection','period','component','topic','standard','edition','assessmentStatus','retrieval'].map(key=>[key,form.elements[key]?.value||'']).filter(([,value])=>value));state.reviewCycleId=form.elements.reviewCycleId?.value||'';state.legalVersionId=form.elements.legalVersionId?.value||'';}};
  const settingsUi=createProjectAiSettings(state,{root,api,task,render,working});
  const localEvaluationUi=createCorpusLocalEvaluationUi(state,{root,api,request,task});
  const payload=()=>({question:state.question,skillId:state.skill,routeId:state.route,executionProfile:state.profile,assistantProfile:state.assistant,versionIds:state.versions,resourceVersionIds:state.resourceVersions,filters:state.filters,
    ...(skillFor(state.skill)?.reviewStage==='monitoring'?{reviewCycleId:state.reviewCycleId}:{}),
    ...(state.skill===loanConditionReview?{legalVersionId:state.legalVersionId}:{})});
  function selectWorkflow(id) {
    if(state.workflow===id)return;
    working();
    reviewDrafts.set(state.workflow,Object.fromEntries(['skill','question','filters','versions','resourceVersions','reviewCycleId','legalVersionId'].map(key=>[key,state[key]])));
    const workspace=workspaceFor(id);
    const skill=workspace.tasks?.[0]||'conversation';
    Object.assign(state,reviewDrafts.get(workspace.id)||{
      skill,question:taskPrompts[skill]||'',filters:{},versions:workspace.tasks?[]:state.projectRecord?.resources?.flatMap(resource=>resource.versions.map(version=>version.id))||[],
      resourceVersions:[],reviewCycleId:'',legalVersionId:''
    },{workflow:workspace.id,estimate:null,current:null,preview:null,error:false,message:'Select the exact sources for this review.'});
    render();
    root.querySelector(`[data-ai-workflow="${workspace.id}"]`)?.focus();
  }
  function scopeControls(skill,versions) {
    const controls=[];
    if(skill?.id===ifcStandardReview)controls.push(`<label>IFC Performance Standard (2012)<select required name="standard"><option value="">Choose one Performance Standard</option>${options(ifcStandards,state.filters.standard)}</select></label><input type="hidden" name="edition" value="2012">`);
    if(skill?.reviewStage==='monitoring'){
      const programs=new Map((state.engagementRecord?.programs||[]).map(program=>[program.id,program.name]));
      const cycles=(state.engagementRecord?.cycles||[]).map(cycle=>({id:cycle.id,label:[programs.get(cycle.programId),cycle.name,[cycle.periodStart,cycle.periodEnd].filter(Boolean).join(' – ')].filter(Boolean).join(' · ')}));
      controls.push(`<label>Monitoring period<select required name="reviewCycleId"><option value="">Choose a retained reporting period</option>${options(cycles,state.reviewCycleId)}</select></label>`);
      if(!cycles.length)controls.push('<p>Add a reporting period in Engagement Monitoring to prepare this task.</p>');
    }
    if(skill?.id===loanConditionReview)controls.push(`<label>Governing loan agreement or amendment<select required name="legalVersionId"><option value="">Choose the original with the conditions</option>${options(versions.map(version=>({id:version.id,label:version.filename||version.title})),state.legalVersionId)}</select></label>`);
    return controls.length?`<div class="ai-review-scope">${controls.join('')}</div>`:'';
  }
  const resultOf=run=>run?.output||run?.result?.output||run?.result||null;
  const passagesOf=run=>run?.passages||run?.knowledge?.passages||run?.evidence?.passages||[];
  const citationsOf=run=>run?.citations||resultOf(run)?.citations||[];
  function reviewBasis(run) {
    const scope=run.context?.reviewScope;
    if(!scope)return '';
    const basis={approved_snapshot:'Approved baseline',current_working_period:'Working monitoring period',
      current_working_due_diligence:'Working due diligence'}[scope.basis]||'Selected review records';
    const coverage=run.context?.reviewCoverage;
    return `<p class="ai-small" data-ai-review-basis>${h(basis)}${scope.cycle?` · ${h(scope.cycle.periodStart)} – ${h(scope.cycle.periodEnd)}`:''}${scope.approvedBaseline?` · baseline ${h(scope.approvedBaseline.id)}`:''}</p>${
      coverage?.scopedFindings>coverage?.findingsWithAuthorizedCitations?`<p>${h(coverage.findingsWithAuthorizedCitations)} of ${h(coverage.scopedFindings)} scoped findings had eligible citations in this run.</p>`:''
    }`;
  }
  function esapLinks(item,run) {
    if((run.skillId||run.skill?.id)!=='es.esap.plan-coverage')return '';
    const findings=new Map((run.context?.findings||[]).map(finding=>[finding.id,finding]));
    const actions=new Map((run.context?.actions||[]).map(action=>[action.id,action]));
    const findingLabels=(Array.isArray(item.fields?.findingIds)?item.fields.findingIds:[]).flatMap(id=>{
      const finding=findings.get(id);
      if(!finding)return [];
      return run.requirements?.find(requirement=>requirement.id===finding.requirementId)?.title||id;
    });
    const actionLabels=ids=>(Array.isArray(ids)?ids:[]).flatMap(id=>actions.has(id)?actions.get(id).description||id:[]);
    const documented=actionLabels(item.fields?.actionIds),candidates=actionLabels(item.fields?.candidateActionIds);
    return `${findingLabels.length?`<p>Findings · ${h(findingLabels.join(' · '))}</p>`:''}${documented.length?`<p>Linked actions · ${h(documented.join(' · '))}</p>`:''}${candidates.length?`<p>Proposed matches · ${h(candidates.join(' · '))}</p>`:''}`;
  }
  function renderRun(run) {
    if(!run)return '<p>Choose a task, select the source versions and review the estimate to begin.</p>';
    const output=resultOf(run),items=run.proposals?.length?run.proposals:output?.items||[],validation=run.validation;
    return `<article class="ai-result" data-ai-run="${h(run.runId||run.id)}"><h2>${h(ES_AI_SKILLS.find(skill=>skill.id===(run.skillId||run.skill?.id))?.purpose||'Project answer')}</h2><p>${h(run.route?.provider||'')} · ${h(run.route?.model||'')} · ${h(run.inference==='transport_simulation'?'Example response':run.inference==='actual'?'Model response':'')} · ${h(run.status==='failed'?'Processing stopped':run.status==='purged'?'Conversation content cleared':'AI draft')}</p><p class="ai-small">Run ${h(run.runId||run.id)} · ${h(run.createdAt||'')} · ${h(run.cost?.status||run.cost?.observedChargeStatus||'cost recorded in run history')}</p>${reviewBasis(run)}${run.error?`<p role="alert">${h(run.error.message)}</p>`:''}${validation?.valid===false?`<p role="alert">This result needs correction before it can become a review draft.</p><pre>${h(JSON.stringify(validation.errors,null,2))}</pre>`:''}${output?.answer?`<p class="ai-answer">${h(output.answer)}</p>`:''}<div class="ai-citations">${citationsOf(run).map((citation,index)=>`<button type="button" data-ai-citation="${index}">Inspect source ${index+1}: ${h(citation.locator||citation.passageId)}</button>`).join('')}</div>${items.map((item,index)=>`<section class="ai-proposal" data-ai-item="${h(item.id)}"><h3>${h(item.fields?.title||state.engagementRecord?.requirements?.find(requirement=>requirement.id===item.requirementId)?.title||item.kind||`Proposal ${index+1}`)}</h3><p>${h(item.text)}</p>${esapLinks(item,run)}${item.coverage?`<p>Coverage: ${h(item.coverage)} · Adequacy: ${h(item.adequacy)} · Judgment: ${h(item.judgment)}</p>`:''}${item.uncertainty?`<p>Evidence limits: ${h(item.uncertainty)}</p>`:''}${item.missingEvidence?'<p>Further evidence is needed for this requirement.</p>':''}<p>Supporting passages: ${h(item.supportingPassageIds?.length||0)} · Contradictory passages: ${h(item.contradictoryPassageIds?.length||0)}</p><details><summary>Review this proposal</summary><form data-ai-review data-item="${h(item.id)}"><label>Reviewed wording<textarea name="text" required rows="4">${h(item.text)}</textarea></label><label>Review decision<select name="decision"><option value="corrected">Correct with explanation</option><option value="accepted">Accept as a draft for professional review</option><option value="rejected">Reject proposal</option></select></label><label>Review explanation<textarea name="comment" required rows="2"></textarea></label><button type="submit">Record review</button></form>${['finding','assessment','action','classification','document_classification'].includes(item.kind)?`<button type="button" data-ai-handoff="${h(item.id)}"${!state.engagement||validation?.valid===false?' disabled':''}>Save as review draft</button>`:'<p>This reviewed draft is retained with its sources in the task history.</p>'}</details></section>`).join('')}<details><summary>Evidence, usage and processing history</summary><pre>${h(JSON.stringify({scope:run.scope,skill:run.skill,manifest:run.evidenceManifestSha256,usage:run.usage,cost:run.cost,stages:run.stages,reviews:run.reviews,validation:run.validation},null,2))}</pre></details></article>`;
  }
  function render() {
    if(disposed)return;
    const versions=state.projectRecord?.resources?.flatMap(resource=>resource.versions.map(version=>({...version,title:resource.title})))||[],routes=state.description.routes||state.description.gateway?.routes||[];
    const workspace=workspaceFor(state.workflow),choices=workspace.tasks?workspace.tasks.map(skillFor).filter(Boolean):taskCatalog;
    if(!choices.some(skill=>skill.id===state.skill))state.skill=choices[0]?.id||'conversation';
    const skill=skillFor(state.skill),needsEngagement=Boolean((workspace.tasks||skill?.reviewStage)&&!state.engagementRecord);
    if(workspace.tasks&&!state.question)state.question=taskPrompts[state.skill]||'';
    const workflows=`<nav class="ai-review-nav" aria-label="Evidence and review workflows">${reviewWorkspaces.map(item=>`<button type="button" data-ai-workflow="${item.id}" aria-pressed="${item.id===workspace.id}">${h(item.label)}</button>`).join('')}</nav>`;
    const reviewHref=new URLSearchParams({account:state.account,project:state.project,engagement:state.engagement});
    if(engagementTabs[workspace.id])reviewHref.set('tab',engagementTabs[workspace.id]);
    if(workspace.id==='monitoring'){
      reviewHref.set('view','supervision');
      if(state.reviewCycleId)reviewHref.set('cycleId',state.reviewCycleId);
    }
    if(workspace.id==='clearance')reviewHref.set('reportTemplate','app-esms-assessment');
    root.classList.add('project-ai');root.setAttribute('aria-busy',String(state.busy));
    root.innerHTML=`<header class="ai-header"><div><p class="ai-eyebrow">E&amp;S Risk Lens</p><h1>Project assistant</h1><p>Explore your evidence, prepare a review task and check its sources.</p></div><a data-ai-project-records data-ai-project-return href="${state.identity?'/project-space?identity='+h(encodeURIComponent(state.identity))+'#personal-notebook':'/?account='+h(encodeURIComponent(state.account))+(state.project?'&amp;project='+h(encodeURIComponent(state.project)):'')}">Project records</a>${state.engagement?`<a data-ai-engagement href="/engagements?${h(reviewHref)}">${workspace.id==='clearance'?'Open ESMS assessment outline':'Open engagement review'}</a>`:''}</header>${state.description.simulation?'<section class="ai-panel" role="note"><strong>Workflow simulation</strong><p>This example workspace uses prepared sources, example model answers and simulated reviewer decisions. Try a task to see how evidence becomes a reviewed project record.</p></section>':''}<p role="${state.error?'alert':'status'}" data-ai-status class="ai-status${state.error?' ai-error':''}">${h(state.message)}</p><section class="ai-panel ai-context">${state.identity?`<div data-ai-personal-context="${h(state.identity)}" data-ai-personal-project="${h(state.project)}"><strong>${h(state.projectRecord?.name||'Practitioner project')}</strong><p>My research · Private on this computer</p><p class="ai-small">Use the selected source versions in your practitioner project. Review source AI permissions and the processing estimate before starting a task.</p></div>`:`<label>Storage account<select data-ai-context="account">${options(state.accounts,state.account)}</select></label><label>Project<select data-ai-context="project"><option value="">Choose a project</option>${options(state.projects,state.project)}</select></label><label>Engagement<select data-ai-context="engagement"><option value="">Project evidence</option>${options(state.engagements,state.engagement)}</select></label>${state.engagementRecord?`<label>Acting local team member<select data-ai-context="actor">${options([...new Set(Object.values(state.engagementRecord.roles).flat())].map(id=>({id,name:id})),state.actor)}</select></label>`:''}`}</section>${state.project?`${workflows}<div class="ai-layout"><div><section class="ai-panel">${settingsUi.markup()}<form data-ai-task><label>Professional assistant<select name="assistantProfile">${options(ES_AI_ASSISTANT_PROFILES,state.assistant)}</select></label><label>Task<select name="skillId">${options(choices,state.skill)}</select></label>${workspace.tasks&&skill?.purpose?`<p class="ai-small" data-ai-review-purpose>${h(skill.purpose)}</p>`:''}${needsEngagement?'<p>Choose an engagement for this review.</p>':''}${scopeControls(skill,versions)}<label>Processing profile<select name="executionProfile">${options(ES_AI_EXECUTION_PROFILES,state.profile)}</select></label><label>Approved model route<select name="routeId"><option value="">Choose a configured route</option>${state.route&&!routes.some(route=>route.id===state.route)?`<option value="${h(state.route)}" selected>${h(state.route)} · unavailable — choose another route</option>`:''}${options(routes.map(route=>({id:route.id,name:`${route.name||route.id} · ${route.provider} · ${route.model}${route.enabled===false?' · setup needed':''}`})),state.route)}</select></label>${settingsUi.taskDetails()}${!routes.length?'<p>AI processing is ready for a server administrator to connect an approved model. You can continue reviewing original evidence in the engagement workspace.</p>':''}<label>Question or task instructions<textarea name="question" required rows="4" placeholder="What does the resettlement plan say about compensation before displacement?">${h(state.question)}</textarea></label>${workspace.id==="evidence"?`<div class="ai-suggestions">${(ES_AI_ASSISTANT_PROFILES.find(profile=>profile.id===state.assistant)?.suggestedQuestions||[]).map(question=>`<button type="button" data-ai-question="${h(question)}">${h(question)}</button>`).join('')}</div>`:''}<details open><summary>Source versions (${versions.length})</summary><fieldset class="ai-sources"><legend>Choose the originals for this task</legend>${versions.map(version=>`<label><input type="checkbox" name="versionId" value="${h(version.id)}"${state.versions.includes(version.id)?' checked':''}>${h(version.filename||version.title)} <small>${h(version.sha256?.slice(0,12))}</small></label>`).join('')}</fieldset></details><details><summary>Institutional standards and guidance</summary><fieldset class="ai-sources"><legend>Choose exact library editions with approved AI and excerpt permissions</legend>${(state.description.libraryVersions||[]).map(version=>`<label><input type="checkbox" name="resourceVersionId" value="${h(version.id)}"${state.resourceVersions.includes(version.id)?' checked':''}>${h(version.title)} · ${h(version.edition)}</label>`).join('')||'<p>Open the Resource library to retain and review a publication.</p>'}</fieldset></details><details><summary>Narrow the knowledge context</summary><div class="ai-filters"><label>Search method<select name="retrieval"><option value="lexical"${state.filters.retrieval==='lexical'?' selected':''}>Text matches</option><option value="hybrid"${state.filters.retrieval==='hybrid'?' selected':''}>Text and related concepts</option><option value="semantic"${state.filters.retrieval==='semantic'?' selected':''}>Related concepts</option></select></label>${[['collection','Document collection'],['period','Reporting period'],['component','Component or site'],['topic','E&S topic'],['standard','Standard'],['edition','Edition'],['assessmentStatus','Assessment status']].filter(([key])=>state.skill!==ifcStandardReview||!['standard','edition'].includes(key)).map(([key,label])=>`<label>${label}<input name="${key}" value="${h(state.filters[key]||'')}"></label>`).join('')}</div></details><div class="ai-actions"><button type="submit" name="operation" value="estimate"${needsEngagement?' disabled':''}>Review processing estimate</button><button type="submit" name="operation" value="run"${!state.estimate?' disabled':''}>${state.estimate?.approvalRequired?'Approve cost and run selected task':'Run selected task'}</button></div>${state.estimate?`<p data-ai-estimate>Estimated maximum: ${h(state.estimate.currency||state.estimate.cost?.currency||'USD')} ${h(((state.estimate.reservedMinorUnits??state.estimate.maxChargeMinorUnits??state.estimate.estimatedChargeMinorUnits??state.estimate.cost?.maxChargeMinorUnits??0)/100).toFixed(4))}. ${h(state.estimate.inputTokens||state.estimate.estimatedInputTokens||'Bounded')} input tokens. The configured route and budget will be checked again before processing.</p>`:''}</form></section><section class="ai-panel" data-ai-result>${renderRun(state.current)}</section>${localEvaluationUi.markup()}</div><aside class="ai-panel"><h2>Available tools</h2><p>Search selected evidence, inspect an exact passage, read a scoped requirement and propose a review draft.</p><p>Review drafts follow the engagement’s assigned roles and approval steps.</p><h2>Conversation and run history</h2><div class="ai-history">${state.runs.map(run=>`<button type="button" data-ai-open="${h(run.runId||run.id)}">${h(run.question||run.input?.question||run.skillId||run.skill?.id||'Evidence task')}<small>${h(run.createdAt||run.startedAt||'')} · ${h(run.route?.provider||'')} · ${h(run.state||'')}</small></button>`).join('')||'<p>Your saved questions and tasks will appear here.</p>'}</div><details><summary>AI history settings</summary><form data-ai-retention><label>Keep conversation content<select name="days">${[['','Until explicitly cleared'],['7','7 days'],['30','30 days'],['90','90 days']].map(([value,label])=>`<option value="${value}"${String(state.description.retention?.contentRetentionDays||'')===value?' selected':''}>${label}</option>`).join('')}</select></label><button type="submit">Save history settings</button></form><p class="ai-small">Expired content is cleared when history is next opened.</p></details><button type="button" data-ai-purge>Clear AI conversation content</button><p class="ai-small">Original evidence and reviewed engagement records stay in their project history.</p></aside></div>`:''}${state.preview?`<section class="ai-panel ai-preview" role="region" aria-label="Source inspection"><h2 tabindex="-1">Original evidence</h2><p>${h(state.preview.title||state.preview.filename||'')} ${h(state.preview.publicationEdition||'')} · ${h(state.preview.locator||'')}</p>${state.preview.rightsNotice?`<p class="ai-small">${h(state.preview.rightsNotice.attribution||'')} ${h(state.preview.rightsNotice.adaptationNotice||'')} ${h((state.preview.rightsNotice.licenseUrls||[]).join(' · '))} ${h((state.preview.rightsNotice.conditions||[]).join(' · '))}</p>`:''}<pre>${h(state.preview.text||state.preview.content||JSON.stringify(state.preview,null,2))}</pre>${state.preview.fileId?`<button type="button" data-ai-original="${h(state.preview.fileId)}">Download retained original</button>`:''}<button type="button" data-ai-close>Close source inspection</button></section>`:''}`;
    root.querySelectorAll('button,select,textarea,input').forEach(el=>{if(state.busy)el.disabled=true;});
  }
  async function task(work,message){if(state.busy)return;working();state.busy=true;state.error=false;state.message=message;render();try{await work();}catch(error){state.message=error.message;state.error=true;}finally{state.busy=false;render();}}
  async function loadContext(){
    const generation=++epoch;
    reviewDrafts.clear();
    Object.assign(state,{projects:[],projectRecord:null,engagementRecord:null,engagements:[],description:{routes:[]},runs:[],current:null,preview:null,
      question:'',estimate:null,versions:[],resourceVersions:[],filters:{},reviewCycleId:'',legalVersionId:''});
    render();
    if(state.identity){
      const mixedUrl=['account','project','engagement','actor'].some(name=>params.has(name));
      const mixedContext=['accountId','projectId','engagementId','actorId'].some(name=>context[name]);
      if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(state.identity)||mixedUrl||mixedContext)
        throw Error('Open one practitioner project without account or engagement selectors.');
      const record=await request('/api/project-spaces/'+encodeURIComponent(state.identity));
      if(disposed||generation!==epoch)return;
      if(record.identityId!==state.identity||record.originOwnership!=='practitioner_project'||!record.project?.id)
        throw Error('The returned practitioner project differs from this assistant context.');
      state.account='';state.project=record.project.id;state.engagement='';state.actor='';
      const description=await api();
      if(disposed||generation!==epoch)return;
      if(description.custody?.kind!=='practitioner_project'||description.custody.identityId!==state.identity)
        throw Error('The assistant did not return the selected practitioner source context.');
      state.projectRecord=record.project;state.description=description;state.runs=description.runs||[];
      settingsUi.applyDefaults();
      const routes=description.routes||description.gateway?.routes||[];
      if(!description.agentSettings&&!routes.some(route=>route.id===state.route))state.route=routes[0]?.id||'';
      if(state.workflow==='evidence'&&!skillFor(state.skill)?.reviewStage)
        state.versions=record.project.resources.flatMap(resource=>resource.versions.map(version=>version.id));
      state.message='Choose an evidence question and the exact private source versions to use.';
      return;
    }
    const projects=await request('/api/projects?account='+encodeURIComponent(state.account));
    if(generation!==epoch)return;
    state.projects=projects;
    if(!projects.some(project=>project.id===state.project))state.project='';
    if(!state.project){state.engagement='';state.message='Choose a project to explore its evidence.';return;}
    const projectRecord=await request('/api/projects/'+encodeURIComponent(state.project)+'?account='+encodeURIComponent(state.account));
    const {engagements}=await request('/api/engagements?account='+encodeURIComponent(state.account)+'&projectId='+encodeURIComponent(state.project));
    if(generation!==epoch)return;
    state.projectRecord=projectRecord;
    state.engagements=engagements;
    if(!engagements.some(item=>item.id===state.engagement))state.engagement='';
    const engagementRecord=state.engagement?await request('/api/engagements/'+encodeURIComponent(state.engagement)+'?account='+encodeURIComponent(state.account)):null;
    if(generation!==epoch)return;
    state.engagementRecord=engagementRecord;
    if(engagementRecord&&!Object.values(engagementRecord.roles).flat().includes(state.actor))state.actor=engagementRecord.roles.preparer[0]||engagementRecord.roles.reviewer[0]||'';
    const description=await api();
    if(generation!==epoch)return;
    state.description=description;
    state.runs=description.runs||[];
    const routes=description.routes||description.gateway?.routes||[];
    settingsUi.applyDefaults();
    if(!description.agentSettings&&!routes.some(route=>route.id===state.route))state.route=routes[0]?.id||'';
    if(state.workflow==='evidence'&&!skillFor(state.skill)?.reviewStage)state.versions=projectRecord.resources.flatMap(resource=>resource.versions.map(version=>version.id));
    state.reviewCycleId=engagementRecord?.cycles?.some(cycle=>cycle.id===initialCycleId)?initialCycleId:'';
    initialCycleId='';
    state.message='Choose an evidence question or a structured review task.';
  }
  function invalidateEstimate() {
    state.estimate=null;
    root.querySelector('[data-ai-estimate]')?.remove();
    root.querySelector('button[value=run]')?.setAttribute('disabled','');
  }
  const onChange=event=>{if(state.busy)return;if(localEvaluationUi.onChange(event))return;
    if(state.busy||settingsUi.onChange(event))return;
    const {name,value,dataset}=event.target,contextKey=dataset.aiContext,priorSkill=state.skill;
    working();
    if(contextKey){
      state[contextKey]=value;
      if(contextKey==='account'){state.project='';state.engagement='';}
      if(contextKey==='project')state.engagement='';
      task(loadContext,'Opening the selected knowledge context…');
      return;
    }
    invalidateEstimate();
    if(name==='assistantProfile'){settingsUi.applyAgent(state.assistant);render();return;}
    if(name==='skillId'){
      if((state.workflow!=='evidence'||skillFor(state.skill)?.reviewStage)&&(!state.question||state.question===taskPrompts[priorSkill]))state.question=taskPrompts[state.skill]||'';
      if(skillFor(state.skill)?.reviewStage&&!skillFor(priorSkill)?.reviewStage&&state.workflow==='evidence')state.versions=[];
      state.current=null;state.preview=null;
    }
    if(name==='legalVersionId'&&value&&!state.versions.includes(value))state.versions=[...state.versions,value];
    if(['skillId','routeId','executionProfile','legalVersionId','reviewCycleId'].includes(name)){
      render();
      root.querySelector(`[data-ai-task] [name="${name}"]`)?.focus();
      return;
    }
  };
  const onSubmit=event=>{if(state.busy)return;if(settingsUi.onSubmit(event))return;const form=event.target;if(!form.matches('[data-ai-task],[data-ai-review],[data-ai-retention]'))return;event.preventDefault();if(form.matches('[data-ai-retention]')){const days=form.elements.days.value;task(async()=>{await api('retention',{contentRetentionDays:days?Number(days):null});state.description=await api();state.message='AI history retention saved for this project and engagement.';},'Saving AI history settings…');return;}if(form.matches('[data-ai-task]')){working();const operation=event.submitter?.value||'estimate';task(async()=>{if(operation==='estimate'){state.estimate=await api('estimate',payload());state.message='Estimate ready. Review the selected sources and processing profile.';}else{state.current=await api('run',{...payload(),estimateDigest:state.estimate?.estimateDigest});state.runs=(await api()).runs||[];state.estimate=null;state.message=state.current.validation?.valid===false?'The generated result needs correction. Inspect the validation notes.':'Draft ready. Inspect the source citations and review each proposal.';}},operation==='estimate'?'Calculating the bounded processing estimate…':'Processing the selected evidence…');}else{const data=new win.FormData(form),runId=state.current.runId||state.current.id;task(async()=>{state.current=await api('review',{runId,itemId:form.dataset.item,decision:data.get('decision'),comment:data.get('comment'),correction:{text:data.get('text')}});state.message='Review explanation saved with this AI run.';},'Saving your review…');}};
  const onClick=event=>{if(state.busy)return;if(localEvaluationUi.onClick(event))return;if(settingsUi.onClick(event))return;const workflow=event.target.closest("[data-ai-workflow]");if(workflow){selectWorkflow(workflow.dataset.aiWorkflow);return;}const original=event.target.closest('[data-ai-original]');if(original){task(async()=>{const response=await win.fetch('/api/resource-files/'+encodeURIComponent(original.dataset.aiOriginal)+'/download',{method:'POST',headers:{'X-ESIA-Workspace':'local','X-ESIA-Account':state.account}});if(!response.ok)throw Error('The retained original is unavailable under its current access rights.');const url=win.URL.createObjectURL(await response.blob()),link=doc.createElement('a');link.href=url;link.download='institutional-original';link.click();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);state.message='Retained institutional original downloaded for inspection.';},'Opening the retained original…');return;}const question=event.target.closest('[data-ai-question]');if(question){working();state.question=question.dataset.aiQuestion;state.estimate=null;render();return;}const open=event.target.closest('[data-ai-open]');if(open){task(async()=>{state.current=await api('open',{runId:open.dataset.aiOpen});state.message='Retained task and evidence history opened.';},'Opening the retained task…');return;}if(event.target.closest('[data-ai-close]')){state.preview=null;render();return;}if(event.target.closest('[data-ai-purge]')){task(async()=>{await api('purge',{conversationContent:true});state.current=null;state.runs=(await api()).runs||[];state.message='AI conversation content cleared. Run digests and engagement review history are retained.';},'Clearing AI conversation content…');return;}const citation=event.target.closest('[data-ai-citation]');if(citation){const ref=citationsOf(state.current)[Number(citation.dataset.aiCitation)],passage=passagesOf(state.current).find(item=>item.id===ref.passageId)||ref;if(passage.resourceVersionId){working();state.preview={text:ref.quote||passage.quote,locator:passage.locator,title:passage.title,publicationEdition:passage.publicationEdition,rightsNotice:passage.rightsNotice,fileId:passage.fileId,resourceVersionId:passage.resourceVersionId,sourceSha256:passage.sourceSha256};state.message='Inspect the cited excerpt and open its retained institutional original.';render();return;}task(async()=>{state.preview=await request(`${state.identity?'/api/project-spaces/'+encodeURIComponent(state.identity):'/api/projects/'+encodeURIComponent(state.project)}/versions/${encodeURIComponent(passage.versionId||passage.documentVersionId)}/passage-preview`,{method:'POST',body:{expectedSha256:passage.sourceSha256||passage.sha256,anchor:{quote:ref.quote||passage.quote,locator:passage.locator||'',...(passage.page?{page:passage.page}:{}),...(ref.quote===passage.quote&&passage.extraction?.range?{range:passage.extraction.range}:{})}}});state.message='Inspect the cited passage against its retained original.';},'Opening the exact source passage…');return;}const handoff=event.target.closest('[data-ai-handoff]');if(handoff){task(async()=>{const result=await api('handoff',{runId:state.current.runId||state.current.id,itemId:handoff.dataset.aiHandoff,expectedRevision:state.engagementRecord.revision});state.engagementRecord=result.engagement;state.message=result.message||'Review draft saved. Continue in the engagement’s source and approval workflow.';},'Saving the selected review draft…');}};
  const onInput=event=>{
    if(state.busy)return;
    settingsUi.onInput(event);
    if(event.target.matches('[data-ai-task] [name="question"]'))invalidateEstimate();
  };
  const onKeyDown=event=>{if(!state.busy)settingsUi.onKeyDown(event);};
  root.addEventListener('input',onInput);root.addEventListener('keydown',onKeyDown);
  root.addEventListener('change',onChange);root.addEventListener('submit',onSubmit);root.addEventListener('click',onClick);render();
  task(async()=>{if(!state.identity)state.accounts=await request('/api/storage-accounts');await loadContext();if(params.get('run')&&state.project){state.current=await api('open',{runId:params.get('run')});state.message='Retained task opened with its sources and review history.';}},'Opening your project knowledge…');
  return {dispose(){disposed=true;epoch++;settingsUi.dispose();root.removeEventListener('input',onInput);root.removeEventListener('keydown',onKeyDown);root.removeEventListener('change',onChange);root.removeEventListener('submit',onSubmit);root.removeEventListener('click',onClick);}};
}
