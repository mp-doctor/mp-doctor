import type { Report } from '@mp-doctor/types'
import { escapeHtml } from './escape'
import { fileLink } from './references'
import { renderSelect } from './select'
import { size } from './sizes'

/**
 * List each reachable file once, preserving every entry that loads it.
 * @param report - Saved measurements with optional reference links.
 * @returns Entry and dependency filters and the file inventory.
 */
export function renderSources({ sizeAnalysis, references }: Report) {
  const sources = sizeAnalysis?.mainPackageSources

  if (sources === undefined || sources.length === 0) {
    return ''
  }

  const entries = new Set<string>()
  const dependencies = new Set<string>()
  const rows = sources
    .toSorted((a, b) => b.bytes - a.bytes)
    .map(item => {
      for (const entry of item.entries) {
        entries.add(entry)
      }

      if (item.dependency !== undefined) {
        dependencies.add(item.dependency)
      }

      return `<tr data-entries="${escapeHtml(JSON.stringify(item.entries))}" data-module="${escapeHtml(item.dependency ?? '')}" data-bytes="${item.bytes}">
    <td>${fileLink(item.file, item.file, references !== undefined)}</td><td>${escapeHtml(item.dependency ?? '—')}</td>
    <td>${item.entries.map(escapeHtml).join(', ')}</td><td>${size(item.bytes)}</td></tr>`
    })

  return `<section id="sources" class="inventory"><h2>Main package sources</h2>
 <p>Reachable files only. Shared files count once in the selection.</p>
 <div class="toolbar filters">${renderSelect('entry', 'Main package entry', [['', 'All entries'], ...[...entries].toSorted().map(value => [value, value])])}
 ${renderSelect('module', 'Main package dependency', [['', 'All dependencies'], ...[...dependencies].toSorted().map(value => [value, value])])}
 <output id="source-total"></output></div>
 <div class="scroll"><table><thead><tr><th>File</th><th>Dependency</th><th>Entries</th><th>Size</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></section>`
}

/**
 * Keep filtered totals independent of diagnostic and CSV filters.
 */
export const SOURCES_SCRIPT = String.raw`
if (document.querySelector('#sources')) {
  const entry = mountSelect('entry')
  const moduleFilter = mountSelect('module')
  const inventory = Array.from(document.querySelectorAll('#sources tbody tr'), row => ({
    row, entries: JSON.parse(row.dataset.entries)
  }))
  function selectSources() {
    let count = 0
    let bytes = 0
    for (const {row, entries} of inventory) {
      row.hidden = (entry.value && !entries.includes(entry.value)) ||
        (moduleFilter.value && moduleFilter.value !== row.dataset.module)
      if (!row.hidden) {
        count++
        bytes += Number(row.dataset.bytes)
      }
    }
    document.querySelector('#source-total').textContent = count + (count === 1 ? ' file' : ' files') + ' · ' + bytes.toLocaleString('en-US') + ' B'
  }
  entry.onchange = moduleFilter.onchange = selectSources
  selectSources()
}
`
