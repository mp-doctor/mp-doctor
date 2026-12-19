import type { DependencySize, Report, Severity } from '@mp-doctor/types'
import { escapeHtml } from './escape'
import { renderSelect } from './select'
import { size } from './sizes'

/**
 * Merge generated sizes with diagnostics attributed through source maps.
 * @param report - Displayed diagnostics and unfiltered byte measurements.
 * @returns Ranked dependencies followed by names with unknown build sizes.
 */
function groups({ sizeAnalysis, findings }: Report) {
  const measured = sizeAnalysis?.dependencies ?? []
  const counts = new Map<string, Record<Severity, number>>()

  for (const { dependency, severity } of findings) {
    if (dependency !== undefined) {
      const count = counts.get(dependency) ?? { error: 0, warn: 0, info: 0 }

      count[severity]++
      counts.set(dependency, count)
    }
  }

  const names = new Set(measured.map(item => item.name))
  const missing = [...counts.keys()].filter(name => !names.has(name)).toSorted()

  return {
    measured,
    counts,
    missing,
  }
}

/**
 * Show byte contributions from each build package without attributing an entire bundle to a mapped source.
 * @param name - Dependency name.
 * @param counts - Diagnostics included in the embedded report.
 * @param maximum - Largest measured dependency in bytes.
 * @param entry - Omitted when only a diagnostic identifies the dependency.
 * @returns Escaped table row.
 */
function dependencyRow(
  name: string,
  counts: Record<Severity, number> | undefined,
  maximum: number,
  entry?: DependencySize,
) {
  const { error, warn, info } = counts ?? { error: 0, warn: 0, info: 0 }
  const label = escapeHtml(name)
  const title = counts
    ? `<a href="#diagnostics" data-package="${label}">${label}</a>`
    : label
  const owners = entry
    ? Object.entries(entry.byPackage)
        .map(
          ([owner, bytes]) =>
            `${escapeHtml(owner || 'Main package')} ${size(bytes)}`,
        )
        .join(' · ')
    : 'No measured files'
  const width = entry && maximum ? (entry.bytes / maximum) * 100 : 0

  return `<tr><th scope="row">${title}<small>${owners}</small></th>
    <td>${entry ? entry.files : '—'}</td><td class="weight"><span class="bar" style="width:${width}%"></span>${entry ? size(entry.bytes) : '—'}</td>
    <td>${error}</td><td>${warn}</td><td>${info}</td></tr>`
}

/**
 * Render dependency rankings and the exact-name filter shared with CSV export.
 * @param report - Current or saved report.
 * @returns Section markup and optional filter control.
 */
export function renderDependencies(report: Report) {
  const { measured, counts, missing } = groups(report)
  const maximum = measured[0]?.bytes ?? 0
  const rows = measured.map(item =>
    dependencyRow(item.name, counts.get(item.name), maximum, item),
  )

  for (const name of missing) {
    rows.push(dependencyRow(name, counts.get(name), maximum))
  }

  const options = [...counts.keys()].toSorted().map(name => [name, name])

  return {
    table: rows.length
      ? `<section id="dependencies">
    <h2>npm dependencies</h2>
    <p>Ranked by emitted size across packages. Select a linked name to filter diagnostics.</p>
    <div class="scroll"><table><thead><tr><th>Dependency</th><th>Files</th><th>Size</th><th>Errors</th><th>Warnings</th><th>Info</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table></div></section>`
      : '',
    filter: options.length
      ? renderSelect('dependency', 'Dependency', [
          ['', 'All dependencies'],
          ...options,
        ])
      : '',
  }
}
