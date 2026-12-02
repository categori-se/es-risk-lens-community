import {normalizeDocumentSections, sectionDocumentLinks} from "../lib/document-sections.js";

const h = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[char]));

/** The owning application supplies its sections, exact authorized sources and
 * command adapter. View/edit state has no professional approval authority. */
export function mountSectionFiles(root, {getEngagement, getSources, sections, assertCurrent = () => {}, canEdit = () => false,
  onCommand, onOpen = () => {}, onUpload, onBusyChange = () => {}, onSaved = () => {}, state = {}} = {}) {
  if (!root?.ownerDocument || ![getEngagement, getSources, onCommand].every(value => typeof value === "function")) throw TypeError("Section files require an engagement, exact sources and a command adapter.");
  const configured = normalizeDocumentSections(sections), engagement = getEngagement();
  const scope = JSON.stringify([engagement?.accountId || "", engagement?.projectId, engagement?.id]);
  if (!engagement?.id || state.scope && state.scope !== scope) throw Error("Open the engagement that owns these section files.");
  state.scope = scope;
  state.sectionId ??= configured[0].id; state.editing ??= false; state.draft ??= {sourceVersionId: "", note: ""};state.drafts ??= new Map();
  state.message ??= "Reuse an exact original in one or several sections.";
  let disposed = false, pending = false;
  const current = () => {
    assertCurrent();
    const value = getEngagement();
    if (disposed || JSON.stringify([value?.accountId || "", value?.projectId, value?.id]) !== scope) throw Error("The section file context has closed.");
    return value;
  };
  function choices() {
    const result = new Map(configured.map(section => [section.id, section]));
    for (const link of current().documentLinks || []) if (!link.restrictedAvailable && typeof link.sectionId === "string" && link.status === "active" && !result.has(link.sectionId)) result.set(link.sectionId, {id: link.sectionId, label: link.sectionLabel});
    return [...result.values()];
  }
  function remember() {
    const form = root.querySelector("[data-section-file-form]");
    if (form) {state.draft = {id: form.dataset.linkId || "", sourceVersionId: form.elements.sourceVersionId.value, note: form.elements.note.value};state.drafts.set(state.sectionId,state.draft);}
  }
  function render() {
    if (disposed) return;
    let e;
    try {e = current();} catch (error) {const message=root.ownerDocument.createElement('p');message.setAttribute('role','alert');message.textContent=error.message;root.replaceChildren(message);return;}
    const list = choices(), sources = getSources(), permitted = canEdit();
    if (!list.some(section => section.id === state.sectionId)) state.sectionId = list[0].id;
    const rows = sectionDocumentLinks(e.documentLinks, state.sectionId), editing = permitted && state.editing;
    const editable = state.draft.id && rows.find(link => link.id === state.draft.id);
    root.innerHTML = `<section class="ew-panel" aria-label="Files by section" aria-busy="${pending}">
      <div class="ew-toolbar"><h2>Files by section</h2><div role="group" aria-label="Section file mode"><button type="button" data-section-files-action="view" aria-pressed="${!editing}">View</button>${permitted ? `<button type="button" data-section-files-action="edit" aria-pressed="${editing}">Edit</button>` : ""}</div></div>
      <label><span>Document section</span><select data-section-files-section>${list.map(section => `<option value="${h(section.id)}"${section.id === state.sectionId ? " selected" : ""}>${h(section.label)} (${sectionDocumentLinks(e.documentLinks, section.id).length})</option>`).join("")}</select></label>
      <p class="ew-small">Section links retain exact source versions. Removing a link keeps the original and its other uses. Linking a file does not approve its contents.</p>
      <p data-section-files-status role="${state.error ? "alert" : "status"}">${h(state.message)}</p>
      ${(state.pendingLinks || []).length ? `<div role="status"><p>These originals were retained, but their section links need an explicit retry.</p><ul>${state.pendingLinks.map((link,index) => `<li>${h(sources.find(source=>source.id===link.sourceVersionId)?.title || link.sourceVersionId)} · ${h(link.sectionLabel)}${editing ? ` <button type="button" data-section-files-action="retry" data-pending-index="${index}">Retry section link</button>` : ""}</li>`).join("")}</ul></div>` : ""}
      <ul class="ew-records">${rows.map(link => {
        const source = sources.find(item => item.id === link.sourceVersionId && item.sha256 === link.sourceSha256);
        const metadata = source?.effectiveMetadata || source?.intakeMetadata;
        return `<li class="ew-record" data-section-file="${h(link.id)}"><div class="ew-toolbar"><strong>${h(source?.title || source?.filename || "Exact original unavailable")}</strong>${source ? `<button type="button" data-section-files-action="open" data-link-id="${h(link.id)}">View file</button>` : ""}${editing ? `<button type="button" data-section-files-action="edit-link" data-link-id="${h(link.id)}">Edit link</button><button type="button" data-section-files-action="remove" data-link-id="${h(link.id)}">Remove link</button>` : ""}</div><p class="ew-small">${h(source?.filename || link.sourceVersionId)} · ${h(source?.availability || "unavailable")}${metadata?.tags?.length ? ` · ${h(metadata.tags.map(tag => tag.label).join(" · "))}` : ""}</p>${link.note ? `<p>${h(link.note)}</p>` : ""}<details><summary>Version and link history</summary><p>Source version ${h(link.sourceVersionId)} · SHA256 <code>${h(link.sourceSha256)}</code></p><p>Link revision ${h(link.revision)} · ${h(link.updatedBy)} · ${h(link.updatedAt)}</p>${(link.history || []).map(prior => `<p>Revision ${h(prior.revision)} · ${h(prior.sectionLabel)} · ${h(prior.note)} · ${h(prior.status)}</p>`).join("")}</details></li>`;
      }).join("") || "<li>No files linked to this section.</li>"}</ul>
      ${editing ? `<form data-section-file-form data-link-id="${h(editable?.id || "")}" class="ew-form ew-grid"><h3 class="ew-wide">${editable ? "Edit section link" : "Reuse an existing file"}</h3><label class="ew-wide"><span>Exact source version</span><select name="sourceVersionId" required${editable ? " disabled" : ""}><option value="">Choose an original</option>${sources.map(source => `<option value="${h(source.id)}"${state.draft.sourceVersionId === source.id ? " selected" : ""}>${h(source.title || source.filename)} · ${h(source.filename)} · ${h(source.id)}</option>`).join("")}</select></label><label class="ew-wide"><span>Section notes / page or table locator</span><textarea name="note" rows="2" maxlength="10000">${h(state.draft.note)}</textarea></label><div class="ew-toolbar ew-wide"><button type="submit">${editable ? "Save link" : "Link file to section"}</button>${editable ? '<button type="button" data-section-files-action="cancel">Cancel edit</button>' : ""}${onUpload ? '<button type="button" data-section-files-action="upload">Upload to this section</button>' : ""}</div></form>` : ""}
    </section>`;
    if (pending) for (const control of root.querySelectorAll("button,input,select,textarea")) control.disabled = true;
  }
  async function save(command, pendingLink) {
    if (pending) return;
    current(); if (!canEdit()) throw Error("Section files require an assigned preparer or reviewer with edit access.");
    pending = true; onBusyChange(true); render();
    let saved = false;
    try {
      const exists = pendingLink && (current().documentLinks || []).some(link => link.status === "active" && link.sourceVersionId === command.sourceVersionId && link.sectionId === command.sectionId);
      if (!exists) await onCommand(command); current(); state.draft = {sourceVersionId: "", note: ""};state.drafts.delete(state.sectionId);
      if (pendingLink) state.pendingLinks = state.pendingLinks.filter(link => link !== pendingLink);
      state.message = command.type === "document-link-remove" ? "Section link removed. The original and other uses remain available." : "Exact original linked to this section. Its contents still require review.";
      state.error = false; saved = true;
    } catch (error) {if (!disposed) {state.message = error.message || "The section link could not be saved."; state.error = true;}}
    finally {pending = false; onBusyChange(false); if (!disposed) render();}
    if (saved && !disposed) onSaved();
  }
  function fail(error) {if (!disposed) {state.message = error.message; state.error = true; render();}}
  function click(event) {
    const button = event.target.closest("[data-section-files-action]");
    if (!button || !root.contains(button) || pending || button.disabled) return;
    event.preventDefault(); event.stopPropagation();
    try {
      const e = current(), action = button.dataset.sectionFilesAction, link = (e.documentLinks || []).find(item => item.id === button.dataset.linkId && item.status === "active");
      remember();
      if (action === "view" || action === "edit") {state.editing = action === "edit"; render();}
      else if (action === "open" && link) onOpen(link.sourceVersionId);
      else if (canEdit() && action === "edit-link" && link) {state.draft = {id: link.id, sourceVersionId: link.sourceVersionId, note: link.note}; render();}
      else if (canEdit() && action === "remove" && link) void save({type: "document-link-remove", id: link.id}).catch(fail);
      else if (canEdit() && action === "retry") {const pendingLink=state.pendingLinks?.[Number(button.dataset.pendingIndex)];if(pendingLink)void save({type:"document-link-save",...pendingLink},pendingLink).catch(fail);}
      else if (canEdit() && action === "cancel") {state.draft = {sourceVersionId: "", note: ""}; render();}
      else if (canEdit() && action === "upload" && onUpload) onUpload(choices().find(section => section.id === state.sectionId));
    } catch (error) {fail(error);}
  }
  function change(event) {
    if (event.target.matches("[data-section-files-section]") && !pending) {
      try {current(); remember();state.sectionId = event.target.value; state.draft = state.drafts.get(state.sectionId) || {sourceVersionId: "", note: ""}; render();}
      catch (error) {fail(error);}
    }
  }
  function submit(event) {
    if (!event.target.matches("[data-section-file-form]")) return;
    event.preventDefault();event.stopPropagation();if (pending) return;
    try {
      current(); remember();
      const section = choices().find(item => item.id === state.sectionId);
      if (!state.draft.sourceVersionId) throw Error("Choose an exact original to link.");
      void save({type: "document-link-save", ...(state.draft.id ? {id: state.draft.id} : {}), sourceVersionId: state.draft.sourceVersionId,
        sectionId: section.id, sectionLabel: section.label, note: state.draft.note}).catch(fail);
    } catch (error) {fail(error);}
  }
  root.addEventListener("click", click);root.addEventListener("change", change);root.addEventListener("input", remember);root.addEventListener("submit", submit);
  render();
  return {refresh() {remember();render();}, dispose() {if (disposed) return;remember();disposed = true;root.removeEventListener("click", click);root.removeEventListener("change", change);root.removeEventListener("input", remember);root.removeEventListener("submit", submit);}};
}
