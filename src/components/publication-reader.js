import {normalizePublicationContent} from "../lib/publication-records.js";
import {renderPublicationFragment, publicationReaderCss} from "../lib/publication-rendering.js";
import {publicationApiBase} from "../lib/publication-transport.js";

const h = value => String(value ?? "").replace(/[&<>"']/g, character => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[character]));
const validId = value => typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,191}(?![\s\S])/.test(value);
function publishedRecord(value, {catalog = false} = {}) {
  if (!value || !validId(value.id) || !validId(value.editionId) || !(catalog ? value.visibility === "public" : ["public", "unlisted"].includes(value.visibility)) ||
      typeof value.sha256 !== "string" || !/^[a-f0-9]{64}(?![\s\S])/.test(value.sha256) || typeof value.issuedAt !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z(?![\s\S])/.test(value.issuedAt) || !Number.isFinite(Date.parse(value.issuedAt))) throw new Error("The published edition identity is invalid.");
  return {...value, content: normalizePublicationContent(value.content)};
}
export function renderPublicationReader({invalidation, catalog = false, studioHref} = {}) {
  const root = document.createElement("div");mountPublicationReader(root, {invalidation, catalog, studioHref});return root;
}
export function mountPublicationReader(root, {invalidation, catalog = false, fetchImpl = globalThis.fetch, baseUrl, studioHref} = {}) {
  const view = root.ownerDocument.defaultView, url = new URL(view.location.href), pathId = /^\/read\/([A-Za-z0-9_.:-]+)\/?$/.exec(url.pathname)?.[1];
  const workspaceNotebookId=url.searchParams.get('workspaceNotebook');
  const publicationId = workspaceNotebookId||pathId || url.searchParams.get("publication"), token = new URLSearchParams(url.hash.slice(1)).get("token");
  const demoCatalog=catalog&&url.searchParams.get('preview')==='demo';
  const controller = new AbortController();let disposed = false, rows = [], cursor, apiBase,notebookCatalog=url.searchParams.get('kind')==='notebooks',catalogSequence=0,publishedEditionId;
  if (!root.ownerDocument.querySelector('[data-publication-reader-style],link[href="/publication-reader.css"]')) {const style = root.ownerDocument.createElement("style");style.dataset.publicationReaderStyle = "";style.textContent = publicationReaderCss;root.ownerDocument.head.append(style);}
  root.classList.add("publication-reader");root.innerHTML = '<p role="status">Loading published editions…</p>';
  async function request(path, body) {
    const response = await fetchImpl(`${apiBase}${path}`, {method: body ? "POST" : "GET", credentials: "omit", redirect: "error", cache: "no-store", signal: controller.signal,
      headers: body ? {"Content-Type": "application/json"} : {}, ...(body ? {body: JSON.stringify(body)} : {})});
    const result = await response.json();if (!response.ok) throw new Error(result.error || "This publication is unavailable or no longer shared.");return result;
  }
  function catalogMarkup(term = "") {
    if (!rows.length) return demoCatalog
      ? '<p>The demo has no public catalogue. Drafts and simulated editions stay in this browser; open Publication Studio to work on them.</p>'
      : `<p>No public ${notebookCatalog ? 'notebook' : 'article'} editions are available.</p>`;
    const shown = rows.filter(row => [row.content.title, row.content.summary, ...row.content.authors, ...row.content.tags, ...row.content.subjects.map(subject => subject.name)].join(" ").toLowerCase().includes(term.toLowerCase().trim()));
    return shown.map(row => `<article class="pr-card"><p class="pr-kicker">${h(row.content.subjects.map(subject => `${subject.type}: ${subject.name}`).join(" · "))}</p><h2><a href="/read?${notebookCatalog?'workspaceNotebook':'publication'}=${encodeURIComponent(row.id)}">${h(row.content.title)}</a></h2>${row.content.subtitle ? `<p>${h(row.content.subtitle)}</p>` : ""}<p>${h(row.content.summary)}</p><p class="pr-byline">${h(row.content.authors.join(" · "))} · ${h(row.issuedAt.slice(0, 10))}</p>${notebookCatalog?`<a class="pr-original-page" href="/read?workspaceNotebook=${encodeURIComponent(row.id)}">Open Published Edition</a>`:`<a class="pr-original-page" href="${h(apiBase)}/api/publication-pages/${encodeURIComponent(row.id)}">Open published web page</a>`}</article>`).join("") || '<p>No public articles match.</p>';
  }
  function showCatalog() {
    view.document.title = 'Published library | E&S publications';
    root.innerHTML = `<header class="pr-header"><p class="pr-kicker">E&S publications</p><h1>Published library</h1><p>Read public issued editions of articles and notebooks.</p><a href="${h(studioHref || `/publications${demoCatalog?'?preview=demo':''}`)}">Open Publication Studio</a></header><nav class="pr-navigation" aria-label="Publication types"><button type="button" data-reader-kind="articles" aria-pressed="${!notebookCatalog}">Articles</button><button type="button" data-reader-kind="notebooks" aria-pressed="${notebookCatalog}">Notebook Editions</button></nav><label class="pr-search"><span>Search titles, authors, subjects and tags</span><input type="search" data-reader-search></label><div data-reader-list>${catalogMarkup()}</div>${cursor ? '<button type="button" data-reader-more>Load more publications</button>' : ""}`;
  }
  const catalogPath=()=>notebookCatalog?'/api/workspace-notebook-publication-catalog':'/api/publication-catalog';
  async function loadCatalog(){if(demoCatalog){rows=[];cursor=null;showCatalog();return;}const generation=++catalogSequence,result=await request(catalogPath());if(disposed||generation!==catalogSequence)return;rows=result.publications.map(row=>publishedRecord(row,{catalog:true}));cursor=result.hasMore?result.nextCursor:null;showCatalog();}
  const ready = (async () => {
    apiBase = publicationApiBase(baseUrl ?? view.ESIA_API_BASE_URL ?? "", view.location.origin);
    if (catalog) {
      await loadCatalog();return;
    }
    if (!validId(publicationId) || workspaceNotebookId&&(pathId||url.searchParams.has('publication')) || token !== null && !/^[A-Za-z0-9_-]{43}(?![\s\S])/.test(token)) throw new Error("Open a complete publication link.");
    const result = await request(workspaceNotebookId?'/api/workspace-notebook-publication-reads':"/api/publication-reads", {...(workspaceNotebookId?{notebookId:publicationId}:{publicationId}), ...(token ? {token} : {})}), publication = publishedRecord(result.publication);
    if (publication.id !== publicationId) throw new Error("The published edition identity is invalid.");
    const content = publication.content, digest = await view.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(content)));
    if ([...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("") !== publication.sha256) throw new Error("The published edition failed its content integrity check.");
    if (disposed) return;
    publishedEditionId=publication.editionId;
    view.document.title = `${content.title} | E&S publications`;
    if (publication.visibility === "unlisted") {const robots = root.ownerDocument.createElement("meta");robots.name = "robots";robots.content = "noindex,nofollow";root.ownerDocument.head.append(robots);}
    root.innerHTML = `<nav class="pr-navigation"><a href="/articles${workspaceNotebookId?'?kind=notebooks':''}">Published library</a><button type="button" data-reader-print>Print article</button>${workspaceNotebookId&&publication.sourceAvailable===true?'<button type="button" data-reader-source>Download Included Native Source</button>':''}</nav>${renderPublicationFragment(content, {id: publication.editionId, issuedAt: publication.issuedAt, sha256: publication.sha256})}`;
  })().catch(error => {if (!disposed && error.name !== "AbortError") {root.textContent = "";const message = root.ownerDocument.createElement("p");message.setAttribute("role", "alert");message.textContent = error.message;root.append(message);}});
  const onInput = event => {if (event.target.matches("[data-reader-search]")) root.querySelector("[data-reader-list]").innerHTML = catalogMarkup(event.target.value);};
  const onClick = async event => {
    if (event.target.matches("[data-reader-print]")) view.print();
    if(event.target.matches('[data-reader-kind]')){const choice=event.target.dataset.readerKind;if(!['articles','notebooks'].includes(choice)||notebookCatalog===(choice==='notebooks'))return;notebookCatalog=choice==='notebooks';rows=[];cursor=null;const address=new URL(view.location.href);if(notebookCatalog)address.searchParams.set('kind','notebooks');else address.searchParams.delete('kind');view.history.replaceState({},'',address.pathname+address.search);root.innerHTML='<p role="status">Loading publications…</p>';try{await loadCatalog();}catch(error){if(!disposed)root.textContent=error.message;}return;}
    if(event.target.matches('[data-reader-source]')){const button=event.target;button.disabled=true;try{const result=await request('/api/workspace-notebook-publication-source',{notebookId:publicationId,editionId:publishedEditionId,...(token?{token}:{})});if(disposed)return;const value=result.download;if(!value||value.notebookId!==publicationId||value.editionId!==publishedEditionId||typeof value.sha256!=='string'||!/^[a-f0-9]{64}$/.test(value.sha256)||typeof value.filename!=='string'||!/^[A-Za-z0-9_.-]{1,120}$/.test(value.filename)||!['application/zip','application/x-ipynb+json','text/html; charset=utf-8'].includes(value.mimeType)||typeof value.base64!=='string'||value.base64.length>1024*1024||!/^[A-Za-z0-9+/]*={0,2}$/.test(value.base64))throw Error('The published native source response is invalid.');const bytes=Uint8Array.from(view.atob(value.base64),char=>char.charCodeAt(0)),digest=await view.crypto.subtle.digest('SHA-256',bytes);if(disposed)return;if([...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('')!==value.sha256)throw new Error('The published native source failed its integrity check.');const objectUrl=view.URL.createObjectURL(new view.Blob([bytes],{type:value.mimeType})),anchor=root.ownerDocument.createElement('a');anchor.href=objectUrl;anchor.download=value.filename;anchor.click();view.setTimeout(()=>view.URL.revokeObjectURL(objectUrl),1000);}catch(error){if(!disposed)button.textContent=error.message||'Native source is no longer available.';}finally{if(!disposed)button.disabled=false;}return;}
    if (!event.target.matches("[data-reader-more]")) return;
    const button = event.target;button.disabled = true;
    const generation=catalogSequence;
    try {const result = await request(`${catalogPath()}?${new URLSearchParams({after: cursor})}`);if (disposed||generation!==catalogSequence) return;
      rows.push(...result.publications.map(row => publishedRecord(row, {catalog: true})));cursor = result.hasMore ? result.nextCursor : null;
      root.querySelector("[data-reader-list]").innerHTML = catalogMarkup(root.querySelector("[data-reader-search]").value);if (!cursor) button.remove();}
    catch (error) {if (!disposed && error.name !== "AbortError") button.textContent = error.message || "Retry loading publications";}
    finally {if (!disposed) button.disabled = false;}
  };
  root.addEventListener("input", onInput);root.addEventListener("click", onClick);
  function dispose() {disposed = true;controller.abort();root.removeEventListener("input", onInput);root.removeEventListener("click", onClick);}
  if (invalidation?.then) invalidation.then(dispose, dispose);
  return {ready, dispose};
}
