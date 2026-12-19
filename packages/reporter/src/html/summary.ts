import type { Report, Severity, Support } from '@mp-doctor/types'
import { escapeHtml } from './escape'
import { renderSelect } from './select'

/**
 * Count only diagnostics retained by the report's configured visibility filters.
 * @param findings - Saved matches, including informational occurrences.
 * @returns Per-rule severity counts and per-target support counts.
 */
function distributions({ findings }: Report) {
  const rules = new Map<string, Record<Severity, number>>()
  const targets = new Map<string, Record<Support, number>>()

  for (const item of findings) {
    const counts = rules.get(item.rule) ?? { error: 0, warn: 0, info: 0 }

    counts[item.severity]++
    rules.set(item.rule, counts)

    for (const [target, result] of Object.entries(item.support)) {
      if (result === undefined) {
        continue
      }

      const tally = targets.get(target) ?? {
        supported: 0,
        unsupported: 0,
        partial: 0,
        unknown: 0,
      }

      tally[result.status]++
      targets.set(target, tally)
    }
  }

  return {
    rules,
    targets,
  }
}

/**
 * Bind a displayed count to an exact filter without placing artifact names in selectors.
 * @param report - Displayed findings and platform targets.
 * @returns Summary tables and their shared diagnostic filter.
 */
export function renderSummary(report: Report) {
  const { rules, targets } = distributions(report)
  const filters: string[][] = []

  function link(text: string, key: string, status: string) {
    const value = JSON.stringify([key, status])

    filters.push([value, status ? `${key} · ${status}` : key])

    return `<a href="#diagnostics" data-summary="${escapeHtml(value)}">${escapeHtml(text)}</a>`
  }

  const versions = new Map<string, string | undefined>(
    Object.entries(report.targets),
  )
  const compatibility = [...targets].map(([target, tally]) => {
    const cells = (
      ['unsupported', 'partial', 'unknown', 'supported'] as const
    ).map(
      status =>
        `<td>${tally[status] ? link(String(tally[status]), target, status) : '0'}</td>`,
    )

    return `<tr><td>${escapeHtml(target)} ${escapeHtml(versions.get(target) ?? '')}</td>${cells.join('')}</tr>`
  })
  const ranked = [...rules]
    .map(([rule, counts]) => ({
      rule,
      error: counts.error,
      warn: counts.warn,
      info: counts.info,
      total: counts.error + counts.warn + counts.info,
    }))
    .toSorted((a, b) => b.total - a.total)
  const rows = ranked.map(
    ({ rule, error, warn, info, total }) =>
      `<tr><td>${link(rule, rule, '')}</td><td>${error}</td><td>${warn}</td><td>${info}</td><td>${total}<span class="bar" style="width:${(100 * total) / report.findings.length}%"></span></td></tr>`,
  )
  const support = compatibility.length
    ? `<h2>Target compatibility</h2><p>Occurrences with a support result for each target.</p>
 <div class="scroll"><table id="compatibility"><thead><tr><th>Target</th><th>Unsupported</th><th>Partial</th><th>Unknown</th><th>Supported</th></tr></thead><tbody>${compatibility.join('')}</tbody></table></div>`
    : ''

  return {
    section: rows.length
      ? `<section class="inventory distribution">${support}
   <h2>Rule distribution · ${escapeHtml(report.platform)}</h2>
   <p>${report.findings.length} displayed findings across ${rows.length} rules. Select a rule or target count to filter diagnostics.</p>
   <div class="scroll"><table id="distribution"><thead><tr><th>Rule</th><th>Errors</th><th>Warnings</th><th>Info</th><th>Total</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></section>`
      : '',
    filter: filters.length
      ? renderSelect('summary-filter', 'Rule or target result', [
          ['', 'All rules and targets'],
          ...filters,
        ])
      : '',
  }
}
