import type { Finding, Report } from '@mp-doctor/types'
import {
  ignoreLines,
  countLabel,
  position,
  supportText,
  scriptContext,
} from '../format'
import { REPORT_FAVICON, REPORT_LOGO } from './brand'
import controls from './controls.ts?inline'
import { renderDependencies } from './dependencies'
import { escapeHtml } from './escape'
import { PACKAGE_SECTION, PACKAGE_SCRIPT } from './graph'
import { renderSources, SOURCES_SCRIPT } from './packages'
import { fileLink, REFERENCE_SECTION, REFERENCE_SCRIPT } from './references'
import { REPORT_SCRIPT } from './script'
import { renderSelect } from './select'
import { renderSizes } from './sizes'
import { REPORT_STYLES } from './styles'
import { renderSummary } from './summary'
import { TREEMAP_SECTION, TREEMAP_SCRIPT } from './treemap'

/**
 * Restrict clickable extension-provided documentation links to web pages.
 * @param url - Optional rule documentation URL retained in the JSON report.
 * @returns Escaped anchor markup or an empty string for other protocols.
 */
function documentationLink(url?: string) {
  return url !== undefined && /^https?:\/\//i.test(url) && URL.canParse(url)
    ? ` <a href="${escapeHtml(url)}">Documentation</a>`
    : ''
}

/**
 * Show the generated location, source code, and rule description.
 * @param item - Diagnostic entry.
 * @param trace - Whether generated locations can open the reference explorer.
 * @returns Escaped table row.
 */
function row(item: Finding, trace: boolean) {
  const details = [
    item.package || 'Main package',
    item.dependency,
    ...(item.relatedLocations
      ? [
          'Related locations',
          ...item.relatedLocations.map(related =>
            [
              related.message,
              position(related),
              related.source && position(related.source),
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        ]
      : []),
  ]
    .filter(Boolean)
    .map(value => escapeHtml(String(value)))
    .join('<br>')
  const source = item.source
    ? `<strong>Source</strong> ${escapeHtml(position(item.source))}${item.sourceSnippet !== undefined ? `<pre class="source-context">${escapeHtml(item.sourceSnippet)}</pre>` : '<br>'}<strong>Generated</strong> `
    : ''
  const location = `${source}${fileLink(item.file, position(item), trace)}<br>${details}`
  const link = documentationLink(item.url)
  const state = item.existing ? 'Existing' : 'New'

  return `<tr data-level="${item.severity}" data-dependency="${escapeHtml(item.dependency ?? '')}">
  <td><b>${item.severity}</b><br>${item.severity === 'info' ? '' : state}</td>
  <td>${escapeHtml(item.feature)}<br><code>${escapeHtml(item.rule)}</code><br>${item.confidence}${item.guarded ? ' · Guarded' : ''}<br>${escapeHtml(scriptContext(item))}</td>
  <td>${location}<pre>${escapeHtml(item.snippet)}</pre></td>
  <td>${escapeHtml(supportText(item))}</td><td>${escapeHtml(item.suggestion)}${link}</td></tr>`
}

/**
 * Use package navigation only when its shared graph renderer is present.
 * @param report - Current or saved report.
 * @returns Whether the report has directed package links to display.
 */
function hasCrossings(report: Report) {
  return (
    report.references !== undefined &&
    (report.sizeAnalysis?.packageReferences?.length ?? 0) > 0
  )
}

/**
 * Link to sections present in the current report.
 * @param sizes - Whether package sizes and the treemap are available.
 * @param packages - Whether the report includes a package graph.
 * @param dependencies - Whether the npm dependency table has rows.
 * @param trace - Whether file references were collected.
 * @returns In-page navigation for the standalone report.
 */
function renderNavigation(
  sizes: boolean,
  packages: boolean,
  dependencies: boolean,
  trace: boolean,
) {
  return `<nav aria-label="Report sections">
${sizes ? '<a href="#sizes">Packages</a><a href="#treemap">Treemap</a>' : ''}
${packages ? '<a href="#package-graph">Package dependencies</a>' : ''}
${dependencies ? '<a href="#dependencies">npm dependencies</a>' : ''}
${trace ? '<a href="#references">References</a>' : ''}
<a href="#diagnostics">Diagnostics</a>
</nav>`
}

/**
 * Generate a filterable report with no external dependencies.
 * @param report - Complete results.
 * @returns Self-contained HTML document.
 */
export function renderHtmlReport(report: Report) {
  const { summary: s } = report
  const dependencies = renderDependencies(report)
  const summary = renderSummary(report)
  const [ignored, ...entries] = ignoreLines(report)
  const packages = hasCrossings(report)
  const trace = report.references !== undefined
  const targets = Object.entries(report.targets).map(
    ([name, version]) =>
      `<span>${escapeHtml(name)} ${escapeHtml(String(version ?? ''))}</span>`,
  )

  // Embed JSON in a non-executable script and escape less-than signs so artifact text cannot close the tag early.
  const data = JSON.stringify(report).replaceAll('<', '\\u003c')

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MP Doctor · Compatibility report</title>${REPORT_FAVICON}<style>${REPORT_STYLES}</style>
<header>
<h1>${REPORT_LOGO}MP Doctor</h1>
<div class="metadata"><strong>${escapeHtml(report.platform)}</strong><span>${countLabel(report.files, 'file')}</span>${targets.join('')}</div>
</header>
${renderNavigation(Boolean(report.sizeAnalysis), packages, Boolean(dependencies.table), trace)}
<main>
${renderSizes(report)}
${report.sizeAnalysis ? TREEMAP_SECTION : ''}
${packages ? PACKAGE_SECTION : ''}
${renderSources(report)}
${dependencies.table}
${trace ? REFERENCE_SECTION : ''}
${summary.section}
${ignored !== undefined ? `<section id="ignores"><h2>${escapeHtml(ignored)}</h2><ul>${entries.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul></section>` : ''}
<section id="diagnostics">
<div class="section-head"><div><h2>Diagnostics</h2><p>New ${s.new} · Existing ${s.existing} · Resolved ${s.resolved}</p></div>
<div class="toolbar"><button id="json">Export JSON</button><button id="csv">Export CSV</button></div></div>
<div class="toolbar filters">
<input id="query" type="search" placeholder="Search features, paths, dependencies, packages, or status" aria-label="Search">
${renderSelect('level', 'Severity', [
  ['', 'All severities'],
  ['error', 'error'],
  ['warn', 'warn'],
  ['info', 'info'],
])}
${renderSelect('origin', 'Code origin', [
  ['', 'All origins'],
  ['application', 'Application'],
  ['dependency', 'Dependencies'],
])}
${dependencies.filter}
${summary.filter}
</div>
<div class="scroll">
<table id="findings"><thead><tr><th>Severity</th><th>Feature and confidence</th><th>Location and snippet</th><th>Support and minimum versions</th><th>Suggestion</th></tr></thead>
<tbody>${report.findings.map(item => row(item, trace)).join('')}</tbody></table></div>
<p class="empty">No matching diagnostics.</p></section></main>
<script type="application/json" id="data">${data}</script>
<script>${controls.replaceAll(/<\/script/gi, '<\\/script')}</script>
<script>const reportData = JSON.parse(document.querySelector('#data').textContent)
${REPORT_SCRIPT}
${trace ? REFERENCE_SCRIPT : ''}
${packages ? PACKAGE_SCRIPT : ''}
${SOURCES_SCRIPT}
${report.sizeAnalysis ? TREEMAP_SCRIPT : ''}</script></html>`
}
