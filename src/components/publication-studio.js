import {mountPublicationManager} from "./publication-manager.js";
import {publicationReaderCss} from "../lib/publication-rendering.js";
import {workspaceRuntime} from '../lib/workspace-runtime.js';
import {effectiveAccountAddress,accountPath,authorizedRouteAccounts,prettyAccountHref} from '../lib/account-routes.js';

const h = value => String(value ?? "").replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[character]));
export function renderPublicationStudio(options = {}) {
  const root = document.createElement("div");mountPublicationStudio(root, options);return root;
}
export function mountPublicationStudio(root, {invalidation,mode,fetchImpl=globalThis.fetch,apiClient,loadSession,signIn,href,context:routeContext,navigate} = {}) {
  const view = root.ownerDocument.defaultView, requested=new URL(href || view.location.href,view.location.href);
  const address=routeContext ? effectiveAccountAddress(requested.href,routeContext,{previewMode:workspaceRuntime(view,{mode})==='demo',origin:view.location.origin}) : requested;
  if(!address)throw Error('The requested publication workspace is unavailable.');
  const query = address.searchParams;
  const runtime=workspaceRuntime(view,{mode}),local=runtime==='local',demo=runtime==='demo';
  const drafts = new Map(),demoTransports=new Map();let disposed = false, mounted, busy = false, accounts = [], selected = query.get("workspaceAccount")||query.get("account") || "local-default", api,context,getEffectiveProjectPermissions,simulationNotice='';
  const controller = new AbortController();
  root.classList.add("publication-studio-shell");
  if (!local && !root.ownerDocument.querySelector("[data-publication-reader-style]")) {const style = root.ownerDocument.createElement("style");style.dataset.publicationReaderStyle = "";style.textContent = publicationReaderCss;root.ownerDocument.head.append(style);}
  const notifyError = error => {if (!disposed) root.querySelector("[data-studio-message]").textContent = error.message || "Publication service unavailable.";};
  function shell() {
    const libraryQuery = new URLSearchParams(demo ? {preview:'demo'} : {});
    if (query.get('project')) libraryQuery.set('project',query.get('project'));
    const libraryTarget = '/articles' + (libraryQuery.size ? '?' + libraryQuery : '');
    const libraryHref = routeContext ? prettyAccountHref(libraryTarget,routeContext,{accountId:selected,previewMode:demo,origin:view.location.origin}) || libraryTarget : libraryTarget;
    root.innerHTML = `<nav class="ps-navigation" aria-label="Publication navigation"><a href="${local ? '/?account=' + encodeURIComponent(selected) : '/project'}">Projects and evidence</a><a href="${local ? '/frameworks?account=' + encodeURIComponent(selected) : '/frameworks'}">Frameworks</a>${local ? "" : `<a href="${h(libraryHref)}">Published library</a>`}</nav><div class="ps-account"><label><span>${demo?"Demo account":local ? "Local storage account" : "Publication workspace"}</span><select data-studio-account>${!accounts.some(account => account.id === selected) ? '<option value="">Select an available account</option>' : ""}${accounts.map(account => `<option value="${h(account.id)}"${account.id === selected ? " selected" : ""}>${h(account.name)}</option>`).join("")}</select></label><p data-studio-message role="status">${demo?simulationNotice+" Drafts and editions stay in this browser.":local ? "Author and export locally. Online sharing uses the authenticated hosted publication service." : "Private collaborators and published audiences are controlled by the hosted service."}</p></div><div data-studio-manager></div>`;
  }
  async function localRequest(path, {method = "GET", body, binary = false} = {}, runtimeId = selected) {
    const response = await fetchImpl(path, {method, credentials: "omit", cache: "no-store", redirect: "error", signal: controller.signal,
      headers: {"X-ESIA-Workspace": "local", "X-ESIA-Account": runtimeId, ...(body === undefined ? {} : {"Content-Type": "application/json"})},
      ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    if (!response.ok) {let message;try {const result = await response.json();message = result.error?.message || result.error;} catch {}throw Object.assign(new Error(message || `Publication request failed (${response.status}).`), {status: response.status});}
    return binary ? response.blob() : response.json();
  }
  function mountAccount(initialPublication) {
    mounted?.dispose();shell();
    const account = accounts.find(item => item.id === selected);
    if (!account) {notifyError(new Error("Select an available storage account to open its publication studio."));return;}
    if (!drafts.has(selected)) drafts.set(selected, {});
    const runtimeId = selected, stableId = local ? account.custodyId : account.id;
    const request = demo?demoTransports.get(selected).request:local ? async (path, options) => {
      const result = await localRequest(path, options, runtimeId);
      return path === "/api/projects" ? result.map(project => ({...project, accountId: stableId})) : result;
    } : async (path, options) => {const result=await api.request(path,options);if(path!=='/api/projects')return result;return (Array.isArray(result)?result:result.projects||[]).map(project=>({...project,permissions:getEffectiveProjectPermissions({...context,project:context.projects.find(row=>row.project_id===project.project_id)||project})}));};
    mounted = mountPublicationManager(root.querySelector("[data-studio-manager]"), {request, accountId: stableId,
      projectId: query.get("project") || account.demoPilot?.projectId || "", initialPublication, mode: demo?'demo':local ? "local" : "hosted", state: drafts.get(selected),
      identityIssuer: local ? undefined : account.identityIssuer,
      onProjectChange: projectId=>{if(!local)return;const address=new URL(view.location.href);if(projectId){address.searchParams.set('project',projectId);query.set('project',projectId);}else{address.searchParams.delete('project');query.delete('project');}view.history.replaceState(null,'',address);void import('../lib/local-navigation.js').then(({updateLocalWorkspaceLinks})=>{if(disposed||selected!==runtimeId)return;updateLocalWorkspaceLinks(root.ownerDocument,{accountId:runtimeId,accountName:account.name,projectId});const banner=root.ownerDocument.querySelector('.local-demo-banner');if(banner){banner.hidden=!account.demoPilot;const link=banner.querySelector('a'),title=banner.querySelector('strong'),message=banner.querySelector('span');if(account.demoPilot){link.href='/?'+new URLSearchParams({account:runtimeId,project:account.demoPilot.projectId});title.textContent=projectId===account.demoPilot.projectId?'Demo simulation':'Populated demo pilot available';message.textContent=projectId===account.demoPilot.projectId?account.demoPilot.notice:'Explore fictional evidence, lifecycle, monitoring, oversight and publication records.';}}});},
      onBusyChange: value => {busy = value;const select = root.querySelector("[data-studio-account]");if (select) select.disabled = value;}});
  }
  const onChange = event => {
    if (!event.target.matches("[data-studio-account]")) return;
    if (busy) {event.target.value = selected;return;}
    if (!local && routeContext && view.location.pathname.startsWith('/@')) {
      const next=authorizedRouteAccounts(routeContext,{previewMode:demo}).find(account=>account.account_id===event.target.value);
      const path=accountPath(next,'publications');
      if(!path){event.target.value=selected;notifyError(Error('This account workspace is unavailable.'));return;}
      if(mounted?.hasDraft()||mounted?.hasPendingWork()){event.target.value=selected;notifyError(Error('Save your publication draft before switching accounts.'));return;}
      const destination=path+(demo?'?preview=demo':'');
      if(navigate)navigate(destination);
      else {view.history.pushState(null,'',destination);view.dispatchEvent(new view.PopStateEvent('popstate'));}
      return;
    }
    selected = event.target.value;const url = new URL(view.location.href);url.searchParams.set("account", selected);if(!local)url.searchParams.set("workspaceAccount",selected);url.searchParams.delete("project");url.searchParams.delete("publication");view.history.replaceState(null, "", url);
    query.delete("project");mountAccount();
    if(!local)view.dispatchEvent(new view.PopStateEvent('popstate'));
  };
  root.addEventListener("change", onChange);shell();
  const ready = (async () => {
    if (local) {accounts = await localRequest("/api/storage-accounts");if (!disposed) mountAccount();return;}
    if(demo){const [{demoWorkspaceContext,demoSimulationNotice},{createDemoPublicationTransport},{demoRouteData},{demoProjectGroups}]=await Promise.all([import('../lib/demo-workspace-data.js'),import('../lib/demo-publications.js'),import('../lib/route-preview-data.js'),import('../lib/demo-project-groups.js')]);simulationNotice=demoSimulationNotice;const initial=demoWorkspaceContext(address.href,{storage:view.sessionStorage,context:routeContext});accounts=demoRouteData.accounts.map(account=>({id:account.account_id,name:account.workspace_label||account.workspace_name||account.name}));selected=initial.account.account_id;
      for(const account of accounts){const params=new URLSearchParams({workspaceAccount:account.id}),context=demoWorkspaceContext('/publications?'+params);for(const group of demoProjectGroups){if(!context.projects.some(project=>group.reviewIds.includes(project.id)))continue;const grouped=demoWorkspaceContext('/publications?'+new URLSearchParams({workspaceAccount:account.id,project:group.id})).projects.find(project=>project.id===group.id);if(grouped&&!context.projects.some(project=>project.id===grouped.id))context.projects.push(grouped);}demoTransports.set(account.id,createDemoPublicationTransport({...context,storage:view.localStorage,cryptoImpl:view.crypto}));}if(!disposed){mountAccount();root.querySelector('[data-studio-message]').textContent=demoSimulationNotice+' Drafts and editions stay in this browser.';}return;}
    const [{loadAuthSession, beginSignIn}, {createEsiaApiClient}, {getCognitoAuthConfig}] = await Promise.all([
      import("../lib/cognito-auth.js"), import("../lib/access-api.js"), import("../lib/auth-config.js")]);
    const auth = await (loadSession||loadAuthSession)();if (disposed) return;
    if (auth.status !== "authenticated") {
      root.querySelector("[data-studio-message]").textContent = "Sign in to manage private articles and publication access.";
      const button = root.ownerDocument.createElement("button");button.type = "button";button.textContent = "Sign in";button.addEventListener("click", () => (signIn||beginSignIn)());root.querySelector("[data-studio-manager]").append(button);return;
    }
    api = apiClient||createEsiaApiClient({baseUrl: view.ESIA_API_BASE_URL || "", origin: view.location.origin, getSession: () => auth.session});
    context=await api.session();({getEffectiveProjectPermissions}=await import('../lib/access-model.js'));
    const config = getCognitoAuthConfig(), identityIssuer = `https://cognito-idp.${config.region}.amazonaws.com/${config.userPoolId}`;
    let initialPublication;
    if (query.get("publication")) initialPublication = (await api.request(`/api/publications/${encodeURIComponent(query.get("publication"))}`)).publication;
    accounts = context.accounts.map(account => ({id: account.account_id, name: account.workspace_label||account.name, identityIssuer}));
    if (initialPublication && !accounts.some(account => account.id === initialPublication.accountId)) accounts.push({id: initialPublication.accountId, name: "Shared publication workspace", identityIssuer});
    selected = initialPublication?.accountId || (accounts.some(account => account.id === (query.get("workspaceAccount")||query.get("account"))) ? (query.get("workspaceAccount")||query.get("account")) : accounts[0]?.id || "");
    if (!disposed) mountAccount(initialPublication);
  })().catch(notifyError);
  function dispose() {disposed = true;controller.abort();mounted?.dispose();root.removeEventListener("change", onChange);}
  if (invalidation?.then) invalidation.then(dispose, dispose);
  return {ready, dispose};
}
