import type { Report, SizeAnalysis } from '@mp-doctor/types'
import { advice } from '../../../../internal/size-advice'
import { escapeHtml } from './escape'
import { fileLink } from './references'

/**
 * Use binary units for readability and retain exact byte counts on hover.
 * @param bytes - Raw size of selected artifacts.
 * @returns A size label with its unit.
 */
export function size(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`
  }

  const [scale, unit] =
    bytes < 1024 ** 2 ? ([1024, 'KiB'] as const) : ([1024 ** 2, 'MiB'] as const)

  return `<span title="${bytes} B">${(bytes / scale).toFixed(2)} ${unit}</span>`
}

/**
 * Show package composition and usage against the strictest enabled budget.
 * @param name - Package label or build total.
 * @param bytes - Measured bytes.
 * @param limit - Optional budget in bytes.
 * @param types - File type totals for this package.
 * @returns One row of the package table.
 */
function packageRow(
  name: string,
  bytes: number,
  limit?: number,
  types?: SizeAnalysis['byPackage'][string],
) {
  const parts = Object.entries(types ?? {}).map(
    ([kind, value]) => `${escapeHtml(kind)} ${size(value)}`,
  )
  const usage =
    limit === undefined
      ? ''
      : `<progress max="${limit}" value="${bytes}" aria-label="${escapeHtml(name)} budget"></progress> <span>${((100 * bytes) / limit).toFixed(1)}%</span>`

  return `<tr><td>${escapeHtml(name)}<small>${parts.join(' · ')}</small></td><td>${size(bytes)}</td><td>${limit === undefined ? '—' : size(limit)}</td>
    <td class="${limit !== undefined && bytes > limit ? 'over' : ''}">${usage || '—'}</td></tr>`
}

/**
 * List extra bytes once per group and show all original paths.
 * @param analysis - Measurements from the current scan.
 * @returns Duplicate summary, or an empty string when the rule was disabled.
 */
function duplicateList({ duplicateAssets, duplicateBytes }: SizeAnalysis) {
  if (!duplicateAssets) {
    return ''
  }

  const rows = duplicateAssets.map(
    ({ files, redundantBytes }) =>
      `<li><span>${files.map(escapeHtml).join('<br>')}</span><b>${size(redundantBytes)}</b></li>`,
  )

  return `<details open><summary>Duplicate assets · ${size(duplicateBytes ?? 0)} redundant</summary><ul>${rows.join('')}</ul></details>`
}

/**
 * Render independent build measurements outside the filterable diagnostics table.
 * @param report - Current scan, or a saved report without a size breakdown.
 * @returns Self-contained package analysis markup.
 */
export function renderSizes({ packages, sizeAnalysis, references }: Report) {
  if (!sizeAnalysis) {
    return ''
  }

  const { byPackage, budgets, totalBytes, totalBudget, largestFiles } =
    sizeAnalysis
  const rows = Object.entries(packages)
    .toSorted(([left], [right]) => Number(right === '') - Number(left === ''))
    .map(([name, bytes]) =>
      packageRow(
        name || 'Main package',
        bytes,
        Object.hasOwn(budgets, name) ? budgets[name] : undefined,
        byPackage[name],
      ),
    )
  const files = largestFiles.map(
    item =>
      `<li><span>${fileLink(item.file, item.file, references !== undefined)}</span><b>${size(item.bytes)}</b></li>`,
  )

  const suggestions = (sizeAnalysis.recommendations ?? []).map(item => {
    const { action, details } = advice(item)
    const paths = item.files.map(path =>
      fileLink(path, path, references !== undefined),
    )

    return `<tr><td>${escapeHtml(action)}<small>${paths.join('<br>')}</small><small>${details.map(escapeHtml).join('<br>')}</small></td><td>${escapeHtml(item.status ?? 'unassessed')}</td><td>${item.scope === 'main' ? 'Main package' : 'Total'}</td><td>${size(item.estimatedBytes)}</td></tr>`
  })

  return `<section id="sizes">
  <h2>Packages</h2>
  <p>Selected build files before platform packaging or compression.</p>
  <div class="scroll"><table aria-label="Package budgets"><thead><tr><th>Package</th><th>Size</th><th>Budget</th><th>Usage</th></tr></thead>
  <tbody>${rows.join('')}</tbody><tfoot>${packageRow('Total', totalBytes, totalBudget)}</tfoot></table></div>
  ${
    suggestions.length
      ? `<details open><summary>Optimization suggestions</summary>
  <p>Each group is evaluated separately. Blocked moves show hypothetical reductions. Recheck budgets when combining moves.</p>
  <div class="scroll"><table aria-label="Optimization suggestions"><thead><tr><th>Action</th><th>Status</th><th>Scope</th><th>Potential reduction</th></tr></thead><tbody>${suggestions.join('')}</tbody></table></div></details>`
      : ''
  }
  <div class="breakdown"><details open><summary>Largest files</summary><ul>${files.join('')}</ul></details>
  ${duplicateList(sizeAnalysis)}</div></section>`
}
