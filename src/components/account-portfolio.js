import {createAccountPortfolio} from "../lib/account-portfolio.js";
import {accountCountryRiskScore} from "../lib/account-risk-context.js";
import {renderAccountRiskContext} from "./account-risk-context.js";
import {renderAccountPortfolioMap} from "./account-portfolio-map.js";

const fmt = new Intl.NumberFormat("en");
const n = value => value == null ? "—" : fmt.format(value);
const h = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
const sharedKeys = ["account", "country", "sector", "status", "theme", "focus", "page", "view", "indicator", "map"];
const filterKeys = ["account", "country", "sector", "status", "theme", "q"];
const list = (values, separator = " · ") => values.filter(Boolean).map(h).join(separator);
const mapViews = {flat: "Flat map", globe: "Globe", hex: "Hex map", "hex-globe":"Hex globe"};

function sourceLink(url, label) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
      return `<a href="${h(parsed.href)}" target="_blank" rel="noopener noreferrer">${h(label)}</a>`;
    }
  } catch { /* The dataset has no usable public source link for this record. */ }
  return h(label);
}

function select(name, label, options, value, emptyLabel = "") {
  return `<label>${h(label)}<select name="${h(name)}">${emptyLabel ? `<option value="">${h(emptyLabel)}</option>` : ""}
    ${options.map(option => `<option value="${h(option.id)}"${option.id === value ? " selected" : ""}>${h(option.label)}</option>`).join("")}
  </select></label>`;
}

function metrics(items) {
  return `<dl class="ap-metrics">${items.map(([label, count]) => `<div><dt>${h(label)}</dt><dd>${n(count)}</dd></div>`).join("")}</dl>`;
}

function caseLinks(cases, label) {
  if (!cases?.length) return "";
  return `<details class="ap-case-links"><summary>${h(label)}</summary><ul>${cases.map(item =>
    `<li>${sourceLink(item.url, item.id)} · ${list([item.mechanism, item.status])}</li>`).join("")}</ul></details>`;
}

function accountSummary(accounts, selected) {
  return `<section class="ap-panel ap-accounts" aria-labelledby="ap-accounts">
    <h2 id="ap-accounts">Configured portfolio sources</h2>
    <ul class="ap-account-list">${accounts.map(({id, label, name, source}) => `<li><button type="button"
      class="ap-account-row" data-ap-account="${h(id)}" aria-label="${h(label)}" aria-pressed="${id === selected}">
      <span><strong>${h(label)}</strong>${name !== label ? `<small>${h(name)}</small>` : ""}</span>
      <span class="ap-account-count"><strong>${source.count == null ? "Register" : n(source.count)}</strong><small>${h(source.unit)}</small></span>
    </button></li>`).join("")}</ul>
  </section>`;
}

function focusSummary(result, accounts, detailsOpen) {
  const {subject, fit, subjectInCohort} = result;
  if (!subject) return "";
  const {label, source} = accounts.find(account => account.id === subject.account);
  return `<section class="ap-panel ap-focus" aria-labelledby="ap-focus-heading">
    <div class="ap-focus-lead">
      <h2 id="ap-focus-heading" tabindex="-1">Focus transaction</h2>
      <p class="ap-focus-name">${sourceLink(subject.url, subject.title)}</p>
      <p class="ap-muted">${list([label, subject.disclosedInstitution !== label && subject.disclosedInstitution, subject.id,
        subject.countryName, subject.nativeSector || subject.sectorName])}</p>
      <div class="ap-actions">
        <button type="button" data-ap-action="match">Match focus filters</button>
        <button type="button" data-ap-action="clear-focus">Clear focus</button>
      </div>
    </div>
    ${Number.isInteger(source.count) ? `<div class="ap-fit"><p class="ap-edition"><strong>${h(label)} peer comparison</strong> <span>${h(source.asOf)}</span></p>
      ${metrics([["Peers in edition", fit.total], ["Same country", fit.country], ["Same sector", fit.sector], ["Same country and sector", fit.both]])}
      <p class="ap-muted ap-match-note">${subject.manual ? "On-device focus. " : ""}${subject.peerKey
        ? (subjectInCohort ? "The matched portfolio record is excluded from these peer results." : "The matched portfolio record is outside these filters.")
        : "No exact portfolio record has been established for this focus."}</p>
    </div>` : ""}
    <details class="ap-focus-details" data-ap-focus-details${(detailsOpen ?? subject.relatedRecords?.length) ? " open" : ""}>
      <summary>Transaction and coverage details</summary>
      <div class="ap-detail-body">
        ${subject.date || subject.role ? `<p>${list([subject.date, subject.role?.replaceAll("_", " ")])}</p>` : ""}
        ${subject.linked ? `<p>Linked World Bank project ${sourceLink(subject.linked.url, subject.linked.id)}</p>` : ""}
        ${subject.classification ? `<p><strong>${h(subject.classification)}</strong> · ${h(subject.classificationScheme || "Disclosed source category")}.`
          + (fit.sameCategory == null || !fit.categoryKnown ? "" : ` ${n(fit.sameCategory)} of ${n(fit.categoryKnown)} classified peers share this category.`) + "</p>" : ""}
        <p>${n(fit.geographyKnown)} peers with a country · ${n(fit.sectorKnown)} with a comparable sector</p>
        ${subject.peerSector && subject.peerSector !== subject.sectorName
          ? `<p>Portfolio sector ${h(subject.peerSector)}. Focus sector ${h(subject.sectorName)}.</p>` : ""}
        ${subject.relatedRecords?.length ? `<p>Financing instruments linked to this World Bank project</p>
          <div class="ap-actions">${subject.relatedRecords.map(record =>
            `<button type="button" data-ap-focus="${h(record.key)}">Use ${h(record.id)} as focus</button>`).join("")}</div>` : ""}
        ${caseLinks(subject.caseLinks, "Public cases linked to the focus")}
      </div>
    </details>
  </section>`;
}

function countryRows(countries, selected, focus) {
  const present = countries.filter(country => country.id !== "unallocated");
  const row = country => `<li><button type="button" class="ap-text-button" data-ap-country="${h(country.id)}"
    aria-pressed="${country.id === selected}">${h(country.label)}</button>
    ${country.id === focus ? '<span class="ap-focus-country">Focus</span>' : ""}<strong>${n(country.count)}</strong></li>`;
  const unallocated = countries.find(country => country.id === "unallocated");
  return `<details class="ap-country-details"><summary>Country breakdown · ${n(present.length)}</summary>
    ${present.length ? `<ul class="ap-country-list">${present.map(row).join("")}</ul>` : "<p>No country-level records in this map scope.</p>"}
  </details>${unallocated ? `<ul class="ap-country-list ap-unallocated">${row(unallocated)}</ul>` : ""}`;
}

function classification(result, accounts) {
  return `<details class="ap-panel ap-details"><summary>Disclosed category coverage</summary>
    <p>Coverage uses the selected records. IBRD and IDA categories, where available, describe the linked World Bank project. DFC categories use the FY2024 disclosure matched to the active workbook by public project number and checked metadata.</p>
    ${result.coverage.length ? `<ul class="ap-coverage">${result.coverage.map(group => {
      const account = accounts.find(item => item.id === group.account);
      return `<li><strong>${h(account.label)}</strong><span>${n(group.known)} of ${n(group.total)} with a category</span>
        <span>${list([...group.categories].sort(([left], [right]) => left.localeCompare(right)).map(([label, count]) => `${label} ${n(count)}`)) || "Category unavailable"}</span></li>`;
    }).join("")}</ul>` : "<p>No records in this cohort.</p>"}
    </details>`;
}

function sourceCoverage(accounts, source) {
  return `<details class="ap-panel ap-details"><summary>Portfolio sources and coverage</summary>
    <p>Each account uses its publisher's record unit and edition. One physical project can appear in multiple accounts. The combined finance view counts records across those sources. Public case links come from CROES edition ${h(source.snapshotId)}.</p>
    <ul class="ap-source-list">${accounts.map(({label, source}) => `<li><strong>${sourceLink(source.url, label)}</strong>
      ${source.asOf ? `<span>${h(source.asOf)} · ${h(source.unit)}</span>` : ""}
      <p>${h(source.coverage)}</p>
      ${source.licenseUrl || source.termsUrl ? `<p>${sourceLink(source.licenseUrl || source.termsUrl, "Reuse terms")}</p>` : ""}
      ${source.classification?.url ? `<p>${sourceLink(source.classification.url, "DFC FY2024 category workbook")} ·
        ${n(source.classification.count)} of ${n(source.count)} exact checked matches.</p>` : ""}
      ${source.sourceRowCount && source.count !== source.sourceRowCount ? `<p>${n(source.sourceRowCount)} workbook rows ·
        ${n(source.repeatedObservationCount)} repeated observations · ${n(source.omittedRedactedCount)} redacted rows.</p>` : ""}
    </li>`).join("")}</ul>
    <p>${source.caseSources.map(item => sourceLink(item.url, item.label)).join(" · ")}</p>
  </details>`;
}

function portfolioRecords(result, accounts) {
  const {total, records, page, pageCount, filters} = result;
  const account = accounts.find(item => item.id === filters.account);
  return `<section class="ap-panel ap-records" aria-labelledby="ap-records">
    <div class="ap-panel-heading"><h2 id="ap-records" tabindex="-1">${h(account ? `${account.label} records` : "Portfolio records")}</h2>
      <span>${n(total)} ${total === 1 ? "record" : "records"}</span></div>
    ${account?.source.count == null && account
      ? `<p>${h(account.source.coverage)}</p><div class="ap-actions">
        ${sourceLink(account.source.url, "Open the publisher's register")}
        ${sourceLink(account.source.statisticsUrl, "Published caseload statistics")}</div>`
      : records.length ? `<ul class="ap-record-list">${records.map(record => {
        const label = accounts.find(item => item.id === record.account)?.label;
        return `<li><div><strong>${sourceLink(record.url, record.title)}</strong>
          <span>${list([label, record.id, record.countryName, record.status])}</span></div>
          <div><strong>${h(record.sectorName || "Sector unavailable")}</strong>
          <span>${list([record.nativeSector, record.product, record.classification])}</span>
          ${record.linked ? `<span>WB project ${sourceLink(record.linked.url, record.linked.id)}</span>` : ""}
          ${filters.theme ? caseLinks(record.caseLinks.filter(item => item.themes.includes(filters.theme)), "Linked public cases") : ""}</div>
          <button type="button" data-ap-focus="${h(record.key)}" aria-label="Use ${h(record.id)} as focus">Use as focus</button>
        </li>`;
      }).join("")}</ul>` : "<p>No records match these filters.</p>"}
    ${pageCount > 1 ? `<nav class="ap-actions ap-pagination" aria-label="Portfolio result pages">
      <button type="button" data-ap-action="previous"${page === 1 ? " disabled" : ""}>Previous</button>
      <span>Page ${n(page)} of ${n(pageCount)}</span>
      <button type="button" data-ap-action="next"${page === pageCount ? " disabled" : ""}>Next</button>
    </nav>` : ""}
  </section>`;
}

function focusControls(options, subject) {
  const presets = options.focus.map(item => ({id: item.key,
    label: `${item.projectName} · ${options.accounts.find(account => account.id === item.account).label} · ${item.title}`}));
  if (subject?.key && !presets.some(item => item.id === subject.key)) {
    presets.unshift({id: subject.key, label: `${subject.title} · ${subject.id}`});
  }
  return `<form data-ap-presets class="ap-presets">${select("focus", "Focus transaction", presets, subject?.key, "Choose a reference transaction")}
    <button type="submit">Set focus</button></form>
    <details class="ap-manual"><summary>Enter a focus transaction</summary>
      <form data-ap-manual>
        ${select("account", "Account", options.accounts.filter(item => !["icsid", "world-bank"].includes(item.id)), subject?.account)}
        <label>Transaction name<input name="title" required maxlength="160" autocomplete="off"></label>
        <label>Public ID, if known<input name="id" maxlength="128" autocomplete="off"></label>
        ${select("country", "Country", options.countries, subject?.country, "Choose a country")}
        ${select("sector", "Sector", options.sectors, subject?.sector, "Choose a sector")}
        <button type="submit">Compare transaction</button>
      </form>
      <p class="ap-muted">Entered details stay in this view and clear when you leave or reload.</p>
    </details>`;
}

function fromAddress(view) {
  const params = new URL(view.location.href).searchParams;
  return Object.fromEntries(sharedKeys.map(key => [key, params.get(key) || ""]));
}

export function mountAccountPortfolio(root, {
  benchmarkUrl = "/data/portfolio-benchmark.json", portfolioUrl = "/data/account-portfolio.json",
  worldUrl = "/data/account-portfolio-world.json", riskUrl = "/data/account-risk-context.json",
  homeHref = "/", projectHref, invalidation, fetchImpl = globalThis.fetch, defaultAccount = '', additionalPortfolio, additionalPortfolios, allowedSourceIds, description
} = {}) {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const controller = new view.AbortController();
  const {signal} = controller;
  const mapNavigation = {};
  let activeFigure;
  signal.addEventListener("abort",()=>activeFigure?.dispose?.(),{once:true});
  let model, world, indicators, result, manual, privateFilters = false, state = fromAddress(view);
  if (!state.account) state.account = defaultAccount;
  root.classList.add("account-portfolio");
  root.innerHTML = `<header class="ap-header">
    <nav class="ap-return-links" aria-label="Workspace navigation">
      ${homeHref ? `<a class="ap-home" href="${h(homeHref)}">Projects</a>` : ""}
      ${projectHref ? `<a class="ap-home" href="${h(projectHref)}">Back to Project</a>` : ""}
    </nav>
    <h1>Portfolio Context</h1>
    <p>${h(description || 'Compare World Bank Group and DFC portfolios, transactions and E&S risk context.')}</p>
  </header>
  <div class="ap-toolbar">
    <nav class="ap-tabs" aria-label="Account context views"></nav>
    <p class="ap-status" role="status">Opening the retained portfolio sources…</p>
  </div>
  <div class="ap-tools" hidden>
    <details class="ap-panel ap-tool" data-ap-focus-tool><summary>Compare a transaction</summary>
      <section class="ap-controls" aria-label="Choose a focus transaction"></section></details>
    <details class="ap-panel ap-tool" data-ap-filter-tool><summary><span>Filter portfolios</span> <small data-ap-filter-state></small></summary>
      <form class="ap-filters" data-ap-filters aria-label="Portfolio filters"></form></details>
  </div>
  <div data-ap-focus-summary></div>
  <div data-ap-results></div>
  <nav class="ap-actions ap-related" aria-label="Related workspaces"><a href="/sectors">Sector Risk Profiles</a></nav>`;
  const status = root.querySelector(".ap-status");
  const tabs = root.querySelector(".ap-tabs");
  const controls = root.querySelector(".ap-controls");
  const tools = root.querySelector(".ap-tools");
  const focusTool = root.querySelector("[data-ap-focus-tool]");
  const filterState = root.querySelector("[data-ap-filter-state]");
  const focusOutput = root.querySelector("[data-ap-focus-summary]");
  const filters = root.querySelector("[data-ap-filters]");
  const output = root.querySelector("[data-ap-results]");

  function draw(navigate = false, target = "") {
    const previousFocus = result?.subject;
    result = model.compare(state, manual);
    const {options} = model;
    const {subject, countries} = result;
    const indicator = indicators.indicators.find(item => item.id === state.indicator) || indicators.indicators[0];
    const risk = state.view === "risk";
    const mapView = Object.hasOwn(mapViews, state.map) ? state.map : "flat";
    state = {...result.filters, view: risk ? "risk" : "", indicator: indicator.id, map: mapView};
    if (navigate) {
      const url = new URL(view.location.href);
      for (const key of sharedKeys) {
        const value = state[key];
        const deviceOnly = privateFilters && ["account", "country", "sector"].includes(key);
        const defaultValue = (key === "page" && value === 1) || (key === "indicator" && !risk) || (key === "map" && value === "flat");
        if (value && !deviceOnly && !defaultValue) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      if (url.href !== view.location.href) view.history.pushState(null, "", url);
    }

    const selectedAccount = options.accounts.find(item => item.id === state.account);
    const selectedCountry = options.countries.find(item => item.id === state.country);
    const selectedSector = options.sectors.find(item => item.id === state.sector);
    const selectedTheme = options.themes.find(item => item.id === state.theme);
    const focusCountry = subject?.country;
    const country = selectedCountry || (focusCountry && options.countries.find(item => item.id === focusCountry));
    const sector = selectedSector && selectedSector.id !== subject?.sector ? selectedSector
      : subject?.sector ? {id: subject.sector, label: subject.sectorName, sourceLabel: subject.nativeSector} : selectedSector;
    const [valueMin, valueMax] = indicator.range;
    const recordCountries = new Map(countries.map(item => [item.id, item.count]));
    const mapCountries = options.countries.map(item => ({
      ...item, count: recordCountries.get(item.id) || 0,
      ...(risk ? {value: accountCountryRiskScore(indicators, item.id, indicator.id)} : {})
    }));
    tabs.innerHTML = `<button type="button" data-ap-view=""${risk ? "" : ' aria-current="page"'}>Portfolio</button>
      <button type="button" data-ap-view="risk"${risk ? ' aria-current="page"' : ""}>Risk context</button>`;
    status.textContent = selectedAccount?.id === "icsid" && selectedAccount.source.count == null
      ? "ICSID dispute register is available through the publisher."
      : `${n(result.total)} matching ${result.total === 1 ? "record" : "records"}${selectedAccount ? ` · ${selectedAccount.label}` : ""}.`;
    tools.hidden = false;
    // Keep an in-progress transaction entry when changing the map or portfolio.
    if (!focusTool.open || target === "#ap-focus-heading" || !controls.hasChildNodes()) {
      controls.innerHTML = focusControls(options, subject);
    }
    const sameFocus = previousFocus === subject || (subject?.key && previousFocus?.key === subject.key);
    focusOutput.innerHTML = focusSummary(result, options.accounts,
      sameFocus ? focusOutput.querySelector("[data-ap-focus-details]")?.open : undefined);
    const activeFacets = [selectedAccount?.label, selectedCountry?.label, selectedSector?.label, selectedTheme?.label, state.status,
      state.q && "Search"].filter(Boolean);
    filterState.textContent = activeFacets.join(" · ");
    filters.innerHTML = `${select("account", "Portfolio source", options.accounts, state.account, "All configured sources")}
      ${select("country", "Country", options.countries, state.country, "All countries")}
      ${select("sector", "Sector", options.sectors, state.sector, "All sectors")}
      ${select("status", "Source status", result.statusOptions, state.status, "All statuses")}
      ${select("theme", "Public case theme", options.themes, state.theme, "All themes")}
      <label>Title or public ID<input name="q" type="search" value="${h(state.q)}" maxlength="160" autocomplete="off"></label>
      <div class="ap-actions"><button type="submit">Apply filters</button><button type="button" data-ap-action="reset">Reset filters</button></div>`;
    const map = !risk && selectedAccount && selectedAccount.source.count == null ? "" : `<section class="ap-panel ap-map" aria-labelledby="ap-map-heading">
      <div class="ap-map-heading">
        <div><h2 id="ap-map-heading">${risk ? "Country risk indicators" : "Portfolio geography"}</h2>
          <p class="ap-muted">${risk ? `${h(indicator.year)} · ${h(indicator.unit)}` : "Select a country to filter the records."}</p>
        </div>
        <div class="ap-map-views" role="group" aria-label="Map view">${[['flat','Flat map'],['globe','Globe']].map(([id,label])=>`<button type="button" data-ap-projection="${id}" aria-pressed="${(mapView==='globe'||mapView==='hex-globe')===(id==='globe')}">${label}</button>`).join('')}<button type="button" data-ap-hex aria-pressed="${mapView==='hex'||mapView==='hex-globe'}">Hex</button></div>
      </div>
      ${risk ? `<div class="ap-indicator">${select("indicator", "Map indicator", indicators.indicators.map(item => ({id: item.id, label: item.label})), indicator.id)}</div>` : ""}
      <div data-ap-map></div>${risk ? "" : countryRows(countries, state.country, focusCountry)}
    </section>`;
    const previousMap=activeFigure&&activeFigure.dataset.mapView!==mapView?activeFigure.querySelector('.account-portfolio-map-canvas')?.cloneNode(true):null;
    activeFigure?.dispose?.();
    output.innerHTML = risk
      ? `<div class="ap-overview ap-risk-overview">${map}${renderAccountRiskContext({country, sector, theme: selectedTheme, themeCoverage: result.themeCoverage, indicators})}</div>
        ${result.themeCases.length ? `<section class="ap-panel">${caseLinks(result.themeCases,
          `Public case sources · ${n(result.themeCases.length)} of ${n(result.themeCoverage.cases)}`)}<p>Portfolio view lists the matching records.</p></section>` : ""}
        ${classification(result, options.accounts)}${sourceCoverage(options.accounts, model.source)}`
      : `<div class="${map ? "ap-overview" : ""}">${map}${accountSummary(options.accounts, state.account)}</div>
        ${classification(result, options.accounts)}${portfolioRecords(result, options.accounts)}${sourceCoverage(options.accounts, model.source)}`;
    const mapHost = output.querySelector("[data-ap-map]");
    if (mapHost) {
      const figure = renderAccountPortfolioMap(world, {
        countries: mapCountries, selectedCountry: state.country, focusCountry,
        view: mapView, mode: risk ? "risk" : "portfolio", valueMin, valueMax, valueLabel: indicator.label,
        navigation: mapNavigation,previousMap,
        onCountry: id => update({country: id, page: 1}, '[data-account-map-control="country"]')
      }, doc);
      if (risk) figure.querySelector(".account-portfolio-map-controls")?.prepend(output.querySelector(".ap-indicator"));
      activeFigure=figure;mapHost.append(figure);
    }
    if (target) root.querySelector(target)?.focus();
  }

  function update(next, target) {
    state = {...state, ...next};
    draw(true, target);
  }
  const input = form => Object.fromEntries(new view.FormData(form));

  root.addEventListener("submit", event => {
    if (!model) return;
    const form = event.target;
    const values = input(form);
    if (form === filters) {
      event.preventDefault();
      update({...values, page: 1}, "[data-ap-filters] [type=submit]");
    } else if (form.matches("[data-ap-presets]")) {
      event.preventDefault();
      manual = null;
      focusTool.open = false;
      update({focus: values.focus}, values.focus ? "#ap-focus-heading" : "[data-ap-presets] select");
    } else if (form.matches("[data-ap-manual]")) {
      event.preventDefault();
      manual = model.manualFocus(values);
      if (!manual) return;
      focusTool.open = false;
      update({focus: ""}, "#ap-focus-heading");
    }
  }, {signal});
  root.addEventListener("change", event => {
    if (event.target.name === "indicator" && output.contains(event.target)) {
      update({indicator: event.target.value}, "[name=indicator]");
    } else if (event.target.name === "account" && event.target.form === filters) {
      update({...input(filters), status: "", page: 1}, "[data-ap-filters] [name=account]");
    }
  }, {signal});
  root.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button || !model) return;
    const {apView, apAccount, apCountry, apFocus, apAction, apMapView} = button.dataset;
    if (apView !== undefined) update({view: apView}, '[aria-current="page"]');
    const projection=event.target.closest('[data-ap-projection]')?.dataset.apProjection;
    if(projection){const hex=state.map==='hex'||state.map==='hex-globe';update({map:hex?(projection==='globe'?'hex-globe':'hex'):projection},`[data-ap-projection="${projection}"]`);return;}
    if(event.target.closest('[data-ap-hex]')){const globe=state.map==='globe'||state.map==='hex-globe',hex=state.map==='hex'||state.map==='hex-globe';update({map:hex?(globe?'globe':'flat'):(globe?'hex-globe':'hex')},'[data-ap-hex]');return;}
    if (Object.hasOwn(mapViews, apMapView)) update({map: apMapView}, `[data-ap-map-view="${apMapView}"]`);
    if (apAccount) update({account: apAccount === state.account ? "" : apAccount, status: "", page: 1}, `[data-ap-account="${apAccount}"]`);
    if (apCountry) update({country: apCountry === state.country ? "" : apCountry, page: 1}, '[data-account-map-control="country"]');
    if (apFocus) {
      manual = null;
      update({focus: apFocus}, "#ap-focus-heading");
    }
    if (apAction === "clear-focus") {
      manual = null;
      focusTool.open = true;
      controls.replaceChildren();
      update({focus: ""}, "[data-ap-presets] select");
    }
    if (apAction === "match") {
      const {account, country, sector} = result.subject;
      privateFilters = !!result.subject.manual;
      update({account, country: result.fit.country == null ? "" : country,
        sector: result.fit.sector == null ? "" : sector,
        status: "", theme: "", q: "", page: 1}, '[data-ap-action="match"]');
    }
    if (apAction === "reset") {
      privateFilters = false;
      update({...Object.fromEntries(filterKeys.map(key => [key, ""])), page: 1}, '[data-ap-action="reset"]');
    }
    if (apAction === "previous" || apAction === "next") {
      update({page: result.page + (apAction === "next" ? 1 : -1)}, "#ap-records");
    }
  }, {signal});
  view.addEventListener("popstate", () => {
    state = fromAddress(view);
    if (!state.account) state.account = defaultAccount;
    manual = null;
    privateFilters = false;
    if (model) draw();
  }, {signal});
  invalidation?.then(() => controller.abort());

  Promise.all([benchmarkUrl, portfolioUrl, worldUrl, riskUrl].map(async url => {
    const response = await fetchImpl(url, {signal});
    if (!response.ok) throw Error("A retained source could not be opened.");
    return response.json();
  })).then(([benchmark, portfolio, geography, riskData]) => {
    if (signal.aborted) return;
    model = createAccountPortfolio(benchmark, portfolio, {referenceCountries: geography.referenceLabels,additionalPortfolio,additionalPortfolios,allowedSourceIds});
    world = geography;
    indicators = riskData;
    draw();
  }).catch(() => {
    if (!signal.aborted) status.textContent = "The retained account context could not be opened. Reload to try again.";
  });
  return () => controller.abort();
}
