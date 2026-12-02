import {documentContextFields} from "../lib/document-context.js";

const h = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[character]);

export function documentFacetOptions(facets, selected = "", empty = "All E&S attributes") {
  return `<option value="">${h(empty)}</option>${Object.entries(documentContextFields).map(([field, title]) => {
    const items = facets.filter(item => item.field === field);
    return items.length ? `<optgroup label="${h(title)}">${items.map(({id, label}) =>
      `<option value="${h(id)}"${selected === id ? " selected" : ""}>${h(label)}</option>`).join("")}</optgroup>` : "";
  }).join("")}`;
}

function chips(values, field) {
  return values.map(value => `<span class="dc-chip dc-chip-${field}">${h(value)}</span>`).join("");
}

export function renderDocumentContextTags(context, {limit = 5} = {}) {
  const groups = Object.keys(documentContextFields).flatMap(field => context.attributes[field].map(value => ({field, value})));
  if (!groups.length) return "";
  return `<div class="dc-chips" aria-label="Recorded document attributes">${groups.slice(0, limit).map(({field, value}) =>
    `<span class="dc-chip dc-chip-${field}" title="${h(`${documentContextFields[field]} · ${value}`)}">${h(value)}</span>`).join("")}
    ${groups.length > limit ? `<small>+${groups.length - limit} more</small>` : ""}</div>`;
}

export function renderDocumentContext(context, {heading = "Document context", showEmpty = false} = {}) {
  const {attributes, project, locations, components, requirements, other} = context;
  const groups = [
    ...Object.entries(documentContextFields).map(([field, title]) => [field, title, attributes[field]]),
    ["locations", "Locations covered", locations], ["components", "Project components", components], ["other", "Other tags", other]
  ].filter(([, , items]) => items.length);
  const projectFacts = [project.name, ...project.countries, ...project.sectors].filter(Boolean);
  if (!showEmpty && !groups.length && !projectFacts.length && !requirements.length) return "";
  return `<section class="dc-context" aria-label="${h(heading)}"><h4>${h(heading)}</h4>
    ${groups.length ? `<dl class="dc-attributes">${groups.map(([field, title, items]) =>
      `<div><dt>${h(title)}</dt><dd class="dc-chips">${chips(items, field)}</dd></div>`).join("")}</dl>` : "<p>No E&S indexing attributes recorded for this version.</p>"}
    ${attributes.standards.length || attributes.frameworks.length ? '<p class="dc-note">Reference tags support discovery. Confirm the governing requirements in the engagement.</p>' : ""}
    ${requirements.length ? `<details><summary>Reviewed engagement requirements · ${requirements.length}</summary>
      <ul>${requirements.map(value => `<li>${h(value)}</li>`).join("")}</ul></details>` : ""}
    ${projectFacts.length ? `<p class="dc-project"><strong>Project context</strong> ${projectFacts.map(h).join(" · ")}</p>` : ""}
  </section>`;
}
