import {createPortfolioBenchmark} from "../lib/portfolio-benchmark.js";

const h = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[character]));
const number = new Intl.NumberFormat("en");
const n = value => number.format(value);
const score = new Intl.NumberFormat("en", {maximumFractionDigits: 1});
const filterKeys = ["scope", "institution", "country", "sector", "theme", "q", "projectKey", "page"];
const engagementKeys = ["account", "project", "engagement", "mode"];
const themeQuestions = {
  "land-livelihoods": "Which affected groups and activities does the plan cover, and what evidence shows restored access or livelihoods?",
  "security-reprisals": "Can affected people raise concerns safely, and what evidence is available about the response?",
  "indigenous-peoples-participation": "Which provisions apply, who participated, and what evidence records continuing commitments and consent where required?",
  "remedy-exit": "Who owns remaining measures after exit, and how will their completion and outcomes be checked?",
  "climate-nature-pollution": "Which baselines, locations, methods and thresholds allow a supervisor to test mitigation over time?",
  "labor-ohs": "Do monitoring and incident records cover contractors and workers exposed to the relevant hazards?",
  "financial-intermediaries": "Which financed activities and subprojects fall within the review, and what evidence can the intermediary provide?",
  "safeguarding-sea-sh": "What safely shareable evidence shows that safeguards and referral arrangements are functioning?"
};

function externalLink(url, label) {
  try {
    const href = new URL(url);
    if (href.protocol === "https:" && !href.username && !href.password) {
      return `<a href="${h(href.href)}" target="_blank" rel="noopener noreferrer">${h(label)}</a>`;
    }
  } catch {}
  return h(label);
}

function reviewNavigation(address, local) {
  const origin = new URLSearchParams(address.hash.slice(1));
  const selected = new URLSearchParams();
  for (const key of engagementKeys) {
    const value = origin.get(key);
    if (value && /^[a-zA-Z\d_.:@-]{1,180}$/.test(value) && (key !== "mode" || value === "authenticated")) {
      selected.set(key, value);
    }
  }
  const label = selected.has("engagement") ? "Return to engagement supervision" : "Open engagement supervision";
  const portfolio = new URLSearchParams();
  for (const key of ["account", "project"]) {
    if (selected.has(key)) portfolio.set(key, selected.get(key));
  }
  const portfolioHref = `${local ? "/oversight" : "/institution"}${portfolio.size ? `?${portfolio}` : ""}`;
  selected.set("tab", "monitoring");
  selected.set("view", "supervision");
  return `<a href="${h(portfolioHref)}">Account portfolio</a><a href="/engagements?${h(selected)}">${label}</a>`;
}

function selectField(name, label, options, emptyLabel) {
  return `<label>${h(label)}<select name="${h(name)}">${emptyLabel ? `<option value="">${h(emptyLabel)}</option>` : ""}${options.map(
    item => `<option value="${h(item.id)}">${h(item.label)}</option>`
  ).join("")}</select></label>`;
}

function renderCategories(result) {
  if (!result.categoryGroups.length) return "";
  return `<ul class="pb-groups">${result.categoryGroups.map(group => `<li>
    <div><strong>${h(group.institution)} · ${h(group.scheme)}</strong>
    <span>${n(group.known)} of ${n(group.total)} classified</span></div>
    <dl>${group.categories.map(category => `<div><dt>${h(category.label)}</dt><dd>${n(category.count)}</dd></div>`).join("")}</dl>
  </li>`).join("")}</ul>`;
}

function renderCases(record) {
  return record.caseLinks.length ? `<details><summary>Public cases (${record.caseLinks.length})</summary><ul>${record.caseLinks.map(
    item => `<li>${externalLink(item.url, item.id)} · ${h(item.mechanism)} · ${h(item.status)}</li>`
  ).join("")}</ul></details>` : "";
}

function renderSubject({subject, subjectInCohort, subjectCategory}) {
  if (!subject) return "";
  return `<section class="pb-panel pb-subject" aria-labelledby="pb-subject">
    <div>
      <h2 id="pb-subject">Reference project</h2>
      <p><strong>${externalLink(subject.url, subject.title)}</strong> · ${h(subject.key)}</p>
      <p>${h(subject.countryName || "Country unallocated")} · ${h(subject.sectorName || "Sector unavailable")} · ${h(subject.status || "Status unavailable")}</p>
      <p>${subject.classification ? `Disclosed category ${h(subject.classification)} · ${h(subject.classificationScheme)}` : "Disclosed classification unavailable"}.
      ${subjectInCohort ? "Peer counts exclude the reference record." : "The reference record is outside the selected cohort."}</p>
      ${subjectCategory?.known ? `<p>${n(subjectCategory.count)} of ${n(subjectCategory.known)} classified peers in this institution share category ${h(subjectCategory.label)}.</p>` : ""}
      ${renderCases(subject)}
    </div>
    <div class="pb-actions">
      ${subject.country || subject.sector ? '<button type="button" data-pb-action="match">Match country and sector</button>' : ""}
      <button type="button" data-pb-action="clear-subject">Clear reference</button>
    </div>
  </section>`;
}

function renderContext(result) {
  const {countryContext, filters, themeCoverage} = result;
  if (!countryContext && !filters.theme) return "";
  return `<section class="pb-panel" aria-labelledby="pb-review-context">
    <h2 id="pb-review-context">Context for evidence review</h2>
    ${countryContext ? `<p><strong>${h(countryContext.countryName || countryContext.country)}</strong> · ${countryContext.value == null
      ? "Government effectiveness data unavailable in the retained edition."
      : `${externalLink(countryContext.url, countryContext.label)} ${score.format(countryContext.value)} of 100 · ${h(countryContext.year)} · ${h(countryContext.publisher)}.`}
    Check which authorities, inspection arrangements and reporting channels apply to the project.</p>` : ""}
    ${filters.theme ? `<p>${n(themeCoverage.matched)} of ${n(themeCoverage.total)} records in the underlying cohort link to ${n(themeCoverage.cases)} retained public accountability cases for this theme.</p>
    <p>${h(themeQuestions[filters.theme] || "What evidence would show that mitigation for this issue is functioning?")}</p>` : ""}
  </section>`;
}

function renderRecords(result) {
  return result.records.length ? `<ul class="pb-records" aria-label="Public WBG project records">${result.records.map(record => `<li>
    <div class="pb-record-title"><strong>${externalLink(record.url, record.title)}</strong><span>${h(record.key)} · ${h(record.countryName || "Country unallocated")} · ${h(record.status || "Status unavailable")}</span></div>
    <div><strong>${h(record.sectorName || "Sector unavailable")}</strong><span>${h(record.sourceSector || record.status || "Status unavailable")}</span></div>
    <div><strong>${h(record.classification || "Category unavailable")}</strong><span>${h(record.classificationScheme || record.status || "Status unavailable")}</span></div>
    <div class="pb-record-controls"><button type="button" data-pb-action="subject" data-key="${h(record.key)}" aria-label="Use ${h(record.title)} as reference">Use as reference</button>
    ${renderCases(record)}</div>
  </li>`).join("")}</ul>` : "<p>No records match these filters. Try broadening the cohort.</p>";
}

function comparisonNotes(result, benchmark, address) {
  const {source, options} = benchmark;
  const {filters, subject, total, known, missing, categoryGroups, countryContext, themeCoverage} = result;
  const link = new URL(address.pathname, address.origin);
  const filterOptions = {scope: options.scopes, institution: options.institutions, country: options.countries,
    sector: options.sectors, theme: options.themes};
  const labels = Object.entries(filterOptions).flatMap(([name, items]) => {
    if (!filters[name]) return [];
    link.searchParams.set(name, filters[name]);
    return items.find(item => item.id === filters[name])?.label || [];
  });
  if (subject) link.searchParams.set("projectKey", subject.key);
  link.searchParams.set("snapshot", source.snapshotId);
  return [
    `Public peer reference · World Bank, IFC and MIGA · snapshot ${source.snapshotId} · ${source.asOf}`,
    ...(subject ? [`Reference: ${subject.title} (${subject.key}) · ${subject.classification || "Category unavailable"}`] : []),
    `Cohort: ${labels.join(" / ")}${subject ? " · Reference record excluded" : ""}`,
    `${n(total)} records · ${n(known)} classified · ${n(missing)} with classification unavailable`,
    ...categoryGroups.map(group => `${group.institution} · ${group.scheme} · ${n(group.known)} of ${n(group.total)} classified${group.categories.length ? ` · ${group.categories.map(category => `${category.label} ${n(category.count)}`).join(", ")}` : ""}`),
    ...(countryContext?.value != null ? [`${countryContext.countryName} · ${countryContext.label} ${countryContext.value} of 100 (${countryContext.year}) · ${countryContext.url}`] : []),
    ...(filters.theme ? [`Public case links: ${n(themeCoverage.matched)} of ${n(themeCoverage.total)} underlying cohort records · ${n(themeCoverage.cases)} cases`] : []),
    filters.q ? "Clear the on-device search to obtain a bookmark that reproduces these counts." : link.href
  ].join("\n");
}

export function mountPortfolioBenchmark(root, {
  dataUrl = "/data/portfolio-benchmark.json", invalidation, local = true, fetchImpl = globalThis.fetch
} = {}) {
  const view = root.ownerDocument.defaultView;
  const controller = new view.AbortController();
  let benchmark, result, disposed = false;
  root.classList.add("portfolio-benchmark");
  root.innerHTML = `<header class="pb-heading">
    <h1>Public investment peer reference</h1>
    <p>Compare disclosed E&amp;S categories within the available World Bank, IFC and MIGA catalogues. Use your account portfolio for the investments and records available to your engagement.</p>
    <nav class="pb-actions" aria-label="Related workspaces">${reviewNavigation(new URL(view.location.href), local)}
      <a href="/sectors">Sector risk profiles</a>
    </nav>
  </header>
  <p data-pb-status role="status">Opening the retained WBG portfolio…</p>
  <form class="pb-panel pb-filters" data-pb-filters hidden></form>
  <div data-pb-results></div>`;
  const status = root.querySelector("[data-pb-status]");
  const form = root.querySelector("[data-pb-filters]");
  const output = root.querySelector("[data-pb-results]");

  function draw(filters, {navigate = false, focus = ""} = {}) {
    result = benchmark.compare(filters);
    const {total, known, missing, page, pageCount, subject} = result;
    const source = benchmark.source;
    for (const key of filterKeys) {
      if (form.elements[key]) form.elements[key].value = result.filters[key] || "";
    }
    if (navigate) {
      const url = new URL(view.location.href);
      for (const key of filterKeys) {
        const value = key === "page" ? page : result.filters[key];
        if (key !== "q" && value && (key !== "page" || value !== 1)) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      if (url.href !== view.location.href || result.filters.q !== (view.history.state?.portfolioSearch || "")) {
        view.history.pushState({portfolioSearch: result.filters.q}, "", url);
      }
    }
    const address = new URL(view.location.href);
    const requestedSnapshot = address.searchParams.get("snapshot");
    status.textContent = `${n(total)} matching ${total === 1 ? "record" : "records"}. Snapshot ${source.snapshotId} contains ${n(source.count)} public catalogue records.${requestedSnapshot && requestedSnapshot !== source.snapshotId ? " The bookmarked snapshot is unavailable in this installation." : ""}`;
    output.innerHTML = `${renderSubject(result)}
      <section class="pb-panel" aria-labelledby="pb-categories">
        <h2 id="pb-categories">Disclosed E&amp;S classifications</h2>
        <dl class="pb-summary">
          <div><dt>${subject ? "Peer records" : "Cohort records"}</dt><dd>${n(total)}</dd></div>
          <div><dt>Classified in source</dt><dd>${n(known)}</dd></div>
          <div><dt>Classification unavailable</dt><dd>${n(missing)}</dd></div>
        </dl>
        <p>Compare within each institution and classification scheme. Categories describe the published record and may reflect an earlier project stage.</p>
        ${renderCategories(result)}
      </section>
      ${renderContext(result)}
      <details class="pb-panel pb-sources">
        <summary>Comparison notes for an engagement</summary>
        <label class="pb-notes-label">Source, cohort and coverage<textarea readonly rows="5">${h(comparisonNotes(result, benchmark, address))}</textarea></label>
      </details>
      <section class="pb-panel" aria-labelledby="pb-records-heading">
        <div class="pb-records-heading">
          <h2 id="pb-records-heading" tabindex="-1">Source projects</h2>
          ${pageCount > 1 ? `<nav class="pb-actions" aria-label="Result pages">
            <button type="button" data-pb-action="previous"${page <= 1 ? " disabled" : ""}>Previous</button>
            <span>Page ${n(page)} of ${n(pageCount)}</span>
            <button type="button" data-pb-action="next"${page >= pageCount ? " disabled" : ""}>Next</button>
          </nav>` : ""}
        </div>
        ${renderRecords(result)}
      </section>
      <details class="pb-panel pb-sources">
        <summary>Source and coverage</summary>
        <p>CROES Global Portfolio Studio snapshot <strong>${h(source.snapshotId)}</strong> · ${h(source.asOf)}. Counts use public World Bank, IFC and MIGA catalogue IDs. A physical project can have more than one institutional record. Activity uses the source status for World Bank and IFC. MIGA issuance history does not establish current activity.</p>
        <p>The theme filter follows exact links to ${n(source.themeCaseCount)} curated public accountability cases. Coverage varies and project records without a match may still have relevant issues.</p>
        <ul>${source.institutionSources.map(item => `<li>${externalLink(item.url, item.id)} · ${n(item.count)} records · ${h(item.date)} · ${externalLink(item.licenseUrl, "CC BY 4.0")}</li>`).join("")}
        ${source.caseSources.map(item => `<li>${externalLink(item.url, item.label)}</li>`).join("")}</ul>
        ${result.countryContext ? `<p>${externalLink(result.countryContext.url, result.countryContext.label)} · ${h(result.countryContext.edition)} · ${externalLink(result.countryContext.licenseUrl, "Source license")}</p>` : ""}
      </details>`;
    if (focus) output.querySelector(focus)?.focus();
  }

  function restoreAddress() {
    const address = new URL(view.location.href);
    const filters = Object.fromEntries(filterKeys.map(key => [key, address.searchParams.get(key) || ""]));
    filters.q = view.history.state?.portfolioSearch ?? filters.q;
    draw({...filters, scope: filters.scope || "active"});
  }

  function submit(event) {
    event.preventDefault();
    draw({...Object.fromEntries(new view.FormData(form)), projectKey: result.subject?.key}, {navigate: true});
  }

  function click(event) {
    const control = event.target.closest("[data-pb-action]");
    if (!control || !benchmark || !result) return;
    const {pbAction: action, key} = control.dataset;
    const {subject, page, filters} = result;
    const options = {navigate: true, focus: "#pb-records-heading"};
    if (action === "next" || action === "previous") {
      draw({...filters, page: page + (action === "next" ? 1 : -1)}, options);
    } else if (action === "subject") {
      draw({...filters, projectKey: key}, {...options, focus: ".pb-subject button"});
    } else if (action === "clear-subject") {
      draw({...filters, projectKey: ""}, options);
    } else if (action === "match" && subject) {
      draw({...filters, country: subject.country === "unallocated" ? "" : subject.country, sector: subject.sector, q: "", page: 1}, options);
    } else if (action === "reset") {
      draw({scope: "active"}, {navigate: true});
    }
  }

  const onPopState = () => { if (benchmark) restoreAddress(); };
  form.addEventListener("submit", submit);
  root.addEventListener("click", click);
  view.addEventListener("popstate", onPopState);
  const ready = (async () => {
    const response = await fetchImpl(dataUrl, {
      credentials: "omit", mode: "same-origin", referrerPolicy: "no-referrer", signal: controller.signal
    });
    if (!response.ok) throw new Error("Snapshot unavailable");
    benchmark = createPortfolioBenchmark(await response.json());
    if (disposed) return;
    const {scopes, institutions, countries, sectors, themes} = benchmark.options;
    form.innerHTML = `<div class="pb-filter-fields">
      ${selectField("scope", "Portfolio scope", scopes)}
      ${selectField("institution", "Institution", institutions, "All institutions")}
      ${selectField("country", "Country or territory", countries, "All countries")}
      ${selectField("sector", "Sector", sectors, "All sectors")}
      ${selectField("theme", "Public case theme", themes, "All themes")}
      <label>Project name or ID<input name="q" type="search" maxlength="120"></label>
    </div><div class="pb-actions"><button type="submit" class="pb-primary">Apply filters</button>
      <button type="button" data-pb-action="reset">Reset filters</button></div>`;
    restoreAddress();
    form.hidden = false;
  })().catch(() => {
    if (!disposed) status.textContent = "The retained WBG portfolio could not be opened. Reload the page to try again.";
  });
  function dispose() {
    if (disposed) return;
    disposed = true;
    controller.abort();
    form.removeEventListener("submit", submit);
    root.removeEventListener("click", click);
    view.removeEventListener("popstate", onPopState);
  }
  invalidation?.then(dispose);
  return {ready, dispose};
}
