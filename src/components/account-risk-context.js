import {accountCountryRisk, accountSectorRisk, accountThemeRisk} from '../lib/account-risk-context.js';

const number = new Intl.NumberFormat('en', {maximumFractionDigits: 3});
const text = value => String(value ?? '').replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[character]));
const id = selection => typeof selection === 'string' ? selection : selection?.id;
const label = selection => typeof selection === 'string' ? selection : selection?.label || selection?.id;

function sourceLink(url, label) {
  try {
    const link = new URL(url);
    if (link.protocol === 'https:' && !link.username && !link.password) {
      return `<a href="${text(link.href)}" target="_blank" rel="noopener noreferrer">${text(label)}</a>`;
    }
  } catch { /* Display the source name without an unusable link. */ }
  return text(label);
}

function renderCountry(country, indicators) {
  if (!id(country)) return '<p>Choose a country on the map or in the filters to see national indicators.</p>';
  const result = accountCountryRisk(indicators, id(country));
  if (!result) return `<p>${text(label(country))} has no retained country indicators.</p>`;

  return `<p><strong>${text(label(country))}</strong> · Published national measures</p>
    <ul class="ac-risk-indicators">${result.findings.map(finding => {
      const edition = String(finding.year) === finding.edition ? '' : ` · ${text(finding.edition)}`;
      const value = finding.value == null ? 'Observation unavailable' : `${number.format(finding.value)} ${text(finding.unit)}`;
      return `<li><strong>${text(finding.label)}</strong><span>${text(finding.dimension)} · ${value} · ${text(finding.year)}${edition}</span>
        <p>${text(finding.interpretation)}</p>
        <small>${sourceLink(finding.url, finding.publisher)} · ${sourceLink(finding.licenseUrl, finding.license)} · ${number.format(finding.coverage)} retained countries and territories</small></li>`;
    }).join('')}</ul>
    <p>Values retain their source scales. Coverage follows exact country codes.</p>`;
}

function renderSector(sector) {
  if (!id(sector)) return '<p>Choose a sector or a focus transaction to see practitioner screening questions.</p>';
  const sourceLabel = sector?.sourceLabel || sector?.sourceSector;
  const {basis, profiles} = accountSectorRisk(id(sector), sourceLabel);
  const context = `<p><strong>${text(label(sector))}</strong>${sourceLabel && sourceLabel !== label(sector) ? ` · ${text(sourceLabel)}` : ''}</p>`;
  if (!profiles.length) return `${context}<p>Confirm the activities, technology and associated facilities to select a relevant <a href="/sectors">sector profile</a>.</p>`;
  const guidance = basis === 'bucket'
    ? 'This portfolio sector suggests the profiles below. Confirm the actual activities before applying their screening questions.'
    : 'Use these questions to check the transaction scope and identify evidence to request.';
  return `${context}<p>${guidance}</p><div class="ac-risk-profiles">${profiles.map((profile, index) => `<details${index === 0 ? ' open' : ''}>
    <summary>${text(profile.name)}</summary><p>${text(profile.description)}</p>
    <ul>${profile.issues.slice(0, 3).map(issue => `<li><strong>${text(issue.label)}</strong><p>${text(issue.screeningQuestions.join(' '))}</p>
      <small>Evidence to check · ${text(issue.evidence.join(' · '))}</small></li>`).join('')}</ul>
    <p><a href="/sectors?sector=${encodeURIComponent(profile.id)}">Full ${text(profile.name.toLowerCase())} profile and sources</a></p>
  </details>`).join('')}</div>`;
}

function renderTheme(theme, coverage) {
  if (!id(theme)) return '<p>Choose a thematic issue to see linked public cases and questions for the transaction review.</p>';
  const screening = accountThemeRisk(id(theme));
  const counts = coverage && ['matched', 'total', 'cases'].every(key => Number.isSafeInteger(coverage[key]) && coverage[key] >= 0);
  return `<p><strong>${text(label(theme))}</strong></p>
    ${counts ? `<p>${number.format(coverage.matched)} of ${number.format(coverage.total)} records in the cohort link to ${number.format(coverage.cases)} retained public cases for this issue. Case coverage depends on the source and account.</p>` : ''}
    ${screening ? `<p>${text(screening.question)}</p><p><strong>Evidence to check</strong> · ${text(screening.evidence)}</p>` : ''}
    <p>Use case links to find documented concerns and follow-up questions. Establish issue relevance and controls from transaction evidence.</p>`;
}

export function renderAccountRiskContext({country, sector, theme, themeCoverage, indicators} = {}) {
  return `<section class="ac-panel ac-risk" aria-label="Risk context">
    <h2>Risk context</h2>
    <div class="ac-risk-lenses">
      <section><h3>Country</h3>${renderCountry(country, indicators)}</section>
      <section><h3>Sector</h3>${renderSector(sector)}</section>
      <section><h3>Thematic issue</h3>${renderTheme(theme, themeCoverage)}</section>
    </div>
  </section>`;
}
