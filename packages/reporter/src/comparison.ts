import type {
  Finding,
  MeasurementChange,
  ReportComparison,
  SizeChange,
} from '@mp-doctor/types'
import { advice } from '../../../internal/size-advice'
import { countLabel, position } from './format'
import { REPORT_FAVICON, REPORT_LOGO } from './html/brand'
import { escapeHtml } from './html/escape'
import { REPORT_STYLES } from './html/styles'
import { markdownTable, markdownCell } from './markdown'

/**
 * Display growth with an explicit plus sign.
 * @param label - Measurement and unit.
 * @param values - Earlier, later and signed values.
 * @returns One measurement row.
 */
function measurement(
  label: string,
  { previous, current, delta }: MeasurementChange,
) {
  return [
    label,
    String(previous),
    String(current),
    delta > 0 ? `+${delta}` : String(delta),
  ]
}

/**
 * Pair mapped positions with the generated locations used in the compared builds.
 * @param label - Type of change.
 * @param item - Diagnostic to display.
 * @param previous - Earlier occurrence for severity changes.
 * @returns One diagnostic row.
 */
function risk(label: string, item: Finding, previous?: Finding) {
  return [
    label,
    previous ? `${previous.severity} → ${item.severity}` : item.severity,
    item.rule,
    item.feature,
    item.source
      ? `${position(item.source)} (generated ${position(item)})`
      : position(item),
  ]
}

/**
 * Position a signed byte difference around a common zero line.
 * @param delta - Current bytes minus previous bytes.
 * @param maximum - Positive scale shared by the inventory.
 * @returns A numeric table cell with a proportional bar.
 */
function deltaCell(delta: number, maximum: number) {
  const width = (50 * Math.abs(delta)) / maximum

  return `<td class="delta">${delta > 0 ? '+' : ''}${delta}<span aria-hidden="true"><i style="width:${width}%;left:${delta < 0 ? 50 - width : 50}%;background:${delta > 0 ? '#b45309' : '#08756b'}"></i></span></td>`
}

/**
 * Escape all report data before embedding it in a standalone comparison.
 * @param headings - Table column labels.
 * @param rows - Plain text cells.
 * @param maximum - Largest absolute byte change for optional delta bars.
 * @returns Scrollable HTML table.
 */
function table(headings: string[], rows: string[][], maximum?: number) {
  const header = headings.map(text => `<th>${escapeHtml(text)}</th>`).join('')
  const body = rows
    .map(
      row =>
        `<tr>${row.map((text, index) => (index === row.length - 1 && maximum !== undefined ? deltaCell(Number(text), maximum) : `<td>${escapeHtml(text)}</td>`)).join('')}</tr>`,
    )
    .join('')

  return `<div class="scroll"><table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table></div>`
}

/**
 * Align target names even when the saved reports use different property orders.
 * @param targets - Versions in the previous and current builds.
 * @returns One label per target, with an arrow for changed versions.
 */
function targetVersions(targets: ReportComparison['targets']) {
  const before = new Map<string, string | undefined>(
    Object.entries(targets.previous),
  )
  const after = new Map<string, string | undefined>(
    Object.entries(targets.current),
  )
  const names = new Set([...before.keys(), ...after.keys()])
  const labels = [...names].map(name => {
    const previous = before.get(name) ?? 'unset'
    const current = after.get(name) ?? 'unset'

    return previous === current
      ? `${name} ${current}`
      : `${name} ${previous} → ${current}`
  })

  return labels.length
    ? `Targets  ${labels.join(' · ')}`
    : 'No targets configured'
}

/**
 * Keep byte changes separate from risk changes and scale bars within each inventory.
 * @param label - Identity column for the inventory.
 * @param items - Complete changes ordered by magnitude.
 * @param format - Requested output medium.
 * @returns Escaped comparison table or plain text rows.
 */
function inventory(
  label: string,
  items: SizeChange[] | undefined,
  format: 'console' | 'html',
) {
  if (items === undefined || items.length === 0) {
    return ''
  }

  const headings = [
    label,
    'Status',
    'Previous (B)',
    'Current (B)',
    'Change (B)',
  ]
  const rows = items.map(item => [
    item.name,
    item.status,
    ...measurement('', item).slice(1),
  ])

  if (format === 'console') {
    return [headings, ...rows].map(row => row.join('  ')).join('\n')
  }

  const maximum = items.reduce(
    (max, item) => Math.max(max, Math.abs(item.delta)),
    1,
  )

  return `<section class="changes"><h2>${label} size changes · ${items.length}</h2>${table(headings, rows, maximum)}</section>`
}

/**
 * Format the same labels and values for terminal output and standalone HTML.
 * @param comparison - Saved report differences.
 * @returns Summary and tables in display order.
 */
function comparisonRows(comparison: ReportComparison) {
  const {
    added,
    resolved,
    changed,
    unchanged,
    files,
    totalBytes,
    packages,
    targets,
  } = comparison

  const checks = (comparison.checks ?? []).map(
    ({ metric, actual, limit, passed }) => [
      metric,
      String(actual),
      String(limit),
      passed ? 'PASS' : 'FAIL',
    ],
  )

  return {
    title: `MP Doctor · ${comparison.platform}`,
    versions: targetVersions(targets),
    summary: `Added ${added.length} · Resolved ${resolved.length} · Changed ${changed.length} · Unchanged ${unchanged}`,
    sizes: [
      measurement('Files', files),
      measurement('Total bytes', totalBytes),
      ...Object.entries(packages).map(([name, bytes]) =>
        measurement(`${name || 'Main package'} (B)`, bytes),
      ),
    ],
    checks,
    risks: [
      ...added.map(item => risk('Added', item)),
      ...changed.map(item => risk('Changed', item.current, item.previous)),
      ...resolved.map(item => risk('Resolved', item)),
    ],
  }
}

/**
 * Limit the summary to the ten largest increases while preserving full JSON inventories.
 * @param comparison - Changes between two builds.
 * @param format - Requested comparison output.
 * @returns A ranked table, omitted without positive growth.
 */
function growthSummary(
  comparison: ReportComparison,
  format: 'console' | 'markdown' | 'html',
) {
  const growth = [
    'Growth driver',
    'Added (B)',
    'Expanded (B)',
    'Reduced (B)',
    'Net (B)',
    'Largest increase',
  ]
  const contributors = (comparison.growthDrivers ?? [])
    .slice(0, 10)
    .map(item => [
      `${item.kind}: ${item.name}`,
      String(item.addedBytes),
      String(item.expandedBytes),
      String(item.reducedBytes),
      `+${item.delta}`,
      `${item.largestIncrease.name} (+${item.largestIncrease.delta} B)`,
    ])

  if (!contributors.length) {
    return ''
  }

  if (format === 'html') {
    return `<section><h2>Top growth drivers</h2>${table(growth, contributors)}</section>`
  }

  return format === 'markdown'
    ? markdownTable(growth, contributors)
    : [growth, ...contributors].map(row => row.join('  ')).join('\n')
}

/**
 * Show signed differences independently of the rounded base and current sizes.
 * @param bytes - Uncompressed bytes, possibly negative.
 * @returns Binary size with a unit.
 */
function readable(bytes: number) {
  const magnitude = Math.abs(bytes)

  if (magnitude < 1024) {
    return `${bytes} B`
  }

  const scale = magnitude < 1024 ** 2 ? 1024 : 1024 ** 2

  return `${(bytes / scale).toFixed(2)} ${scale === 1024 ? 'KiB' : 'MiB'}`
}

/**
 * Place platform-wide measurements before per-package rows to survive truncation.
 * @param comparison - Changes computed from the two stored snapshots.
 * @returns PR measurements, excluding unavailable duplicate data.
 */
function pullRequestRows(comparison: ReportComparison) {
  const { riskCounts, duplicateBytes, files, totalBytes, packages } = comparison
  const rows: string[][] = []

  function bytes(label: string, item: MeasurementChange) {
    rows.push([
      label,
      readable(item.previous),
      readable(item.current),
      `${item.delta > 0 ? '+' : ''}${readable(item.delta)}`,
    ])
  }

  if (riskCounts) {
    rows.push(
      measurement('Errors', riskCounts.error),
      measurement('Warnings', riskCounts.warn),
    )
  }

  if (packages['']) {
    bytes('Main package', packages[''])
  }

  if (duplicateBytes) {
    bytes('Duplicate assets', duplicateBytes)
  }

  bytes('Total size', totalBytes)
  rows.push(measurement('Files', files))

  for (const [name, item] of Object.entries(packages)) {
    if (name) {
      bytes(name, item)
    }
  }

  return rows
}

/**
 * Keep main-package transfers separate from whole-build savings. A blocked
 * action cannot contribute usable savings even when a projected size exists.
 * @param comparison - Current recommendations attached by the comparison engine.
 * @returns Ranked and escaped optimization summary for the job log.
 */
function optimizationSummary(comparison: ReportComparison) {
  const items = comparison.recommendations

  if (items?.length === 0 || items === undefined) {
    return ''
  }

  const rows = items
    .filter(item => item.status !== 'blocked')
    .toSorted((a, b) => b.estimatedBytes - a.estimatedBytes)
  const blocked = items.length - rows.length

  return [
    '### Size recommendations',
    `${countLabel(rows.length, 'candidate')} · ${blocked} blocked. Estimates are independent. Moves reduce the main package only.`,
    markdownTable(
      ['Action', 'Status', 'Scope', 'Estimated reduction', 'Example file'],
      rows
        .slice(0, 10)
        .map(item => [
          advice(item).action,
          item.status ?? 'unassessed',
          item.scope,
          readable(item.estimatedBytes),
          item.files[0] ?? '',
        ]),
    ),
  ]
    .filter(Boolean)
    .join('\n\n')
}

/**
 * Render a comparison without reading build artifacts or changing either report.
 * @param comparison - Output from compareReports.
 * @param format - Plain text, a self-contained HTML document or a Markdown job summary.
 * @returns Formatted output without a trailing newline.
 * @example
 * ```typescript
 * import { formatComparison } from '@mp-doctor/reporter'
 * import { analyze, compareReports } from 'mp-doctor'
 * const diff = compareReports(analyze({ outDir: 'old' }), analyze({ outDir: 'new' }))
 * console.log(formatComparison(diff))
 * ```
 */
export function formatComparison(
  comparison: ReportComparison,
  format: 'console' | 'html' | 'markdown' = 'console',
) {
  const { title, versions, summary, sizes, risks, checks } =
    comparisonRows(comparison)
  const measurements = ['Measurement', 'Previous', 'Current', 'Change']
  const diagnostics = ['Change', 'Severity', 'Rule', 'Feature', 'Location']

  const growth = growthSummary(comparison, format)
  const limits = ['Check', 'Actual', 'Limit', 'Result']

  if (format === 'markdown') {
    return [
      `## ${markdownCell(title)}`,
      markdownCell(versions),
      summary,
      markdownTable(
        limits,
        checks.toSorted(
          (a, b) => Number(a[3] === 'PASS') - Number(b[3] === 'PASS'),
        ),
      ),
      markdownTable(
        ['Measurement', 'Base', 'Current', 'Change'],
        pullRequestRows(comparison),
      ),
      growth,
      markdownTable(diagnostics, risks),
      optimizationSummary(comparison),
    ]
      .filter(Boolean)
      .join('\n\n')
  }

  const details = [
    growth,
    inventory('Dependency', comparison.dependencySizeChanges, format),
    inventory('File', comparison.fileSizeChanges, format),
  ].filter(Boolean)

  if (format === 'console') {
    const rows = [
      ...(checks.length ? [limits, ...checks] : []),
      measurements,
      ...sizes,
      ...(risks.length ? [diagnostics, ...risks] : []),
    ]

    return [
      title,
      versions,
      summary,
      ...rows.map(row => row.join('  ')),
      ...details,
    ].join('\n')
  }

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} · Report comparison</title>${REPORT_FAVICON}<style>${REPORT_STYLES}</style>
<h1>${REPORT_LOGO}${escapeHtml(title)}</h1><p>${escapeHtml(versions)}</p>
${checks.length ? table(limits, checks) : ''}
<section id="sizes"><h2>Build comparison</h2>${table(measurements, sizes)}</section>
${details.join('')}
<h2>${escapeHtml(summary)}</h2>${risks.length ? table(diagnostics, risks) : '<p>No risk changes.</p>'}</html>`
}
