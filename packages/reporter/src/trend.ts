import type { ReportTrend, TrendBuild } from '@mp-doctor/types'
import { escapeHtml } from './html/escape'
import { trendPage } from './html/trend'

/**
 * Use one table model so terminal output and offline pages show identical values.
 */
type Row = (string | number)[]

/**
 * Preserve missing inventories separately from absent package names.
 * @param builds - Ordered build measurements.
 * @param field - Inventory to expand into rows.
 * @returns One series per root or dependency.
 */
function series(
  builds: TrendBuild[],
  field: 'packages' | 'dependencies',
): Row[] {
  const names = new Set(
    builds.flatMap(build => Object.keys(build[field] ?? {})),
  )

  return [...names].map(name =>
    ([name || 'Main'] as Row).concat(
      builds.map(build => {
        const values = build[field]

        if (!values) {
          return 'N/A'
        }

        return Object.hasOwn(values, name) ? (values[name] ?? '—') : '—'
      }),
    ),
  )
}

/**
 * Assemble the timeline and detail tables in chronological order.
 * @param trend - History returned by analyzeTrend.
 * @returns Named tables with column labels and body rows.
 */
function tables({ builds, growth }: ReportTrend) {
  const columns = ['Bytes', ...builds.map((_, index) => `#${index + 1}`)]
  const { history, issues } = buildRows(builds)

  return [
    {
      title: 'Builds',
      headers: [
        '#',
        'Label',
        'Bytes',
        'Files',
        'Open',
        'Added',
        'Persistent',
        'Resolved',
        'Commit',
        'Time',
        'Version',
        'File sizes',
        'npm sizes',
      ],
      rows: history,
    },
    { title: 'Packages', headers: columns, rows: series(builds, 'packages') },
    {
      title: 'npm dependencies',
      headers: columns,
      rows: series(builds, 'dependencies'),
    },
    {
      title: 'Consecutive growth',
      headers: [
        'Kind',
        'Name',
        'From #',
        'To #',
        'Start (B)',
        'End (B)',
        'Gain (B)',
      ],
      rows: growth.map(run => [
        run.kind,
        run.name,
        run.start,
        run.end,
        run.previous,
        run.current,
        `+${run.delta}`,
      ]),
    },
    {
      title: 'Issues',
      headers: ['Build #', 'Status', 'Severity', 'Rule', 'Feature', 'Location'],
      rows: issues,
    },
  ]
}

/**
 * Escape every value before adding markup to a row.
 * @param cells - Plain cell values.
 * @param tag - Column label or data cell.
 * @returns A complete table row.
 */
function row(cells: Row, tag: 'td' | 'th') {
  return `<tr>${cells.map(value => `<${tag}>${escapeHtml(String(value))}</${tag}>`).join('')}</tr>`
}

/**
 * Render a saved history without reading the original build artifacts.
 * @param trend - Ordered measurements from core.
 * @param format - Terminal text or a standalone HTML document.
 * @returns Formatted history.
 * @example
 * ```typescript
 * import { formatTrend } from '@mp-doctor/reporter'
 * const html = formatTrend(history, 'html')
 * ```
 */
export function formatTrend(
  trend: ReportTrend,
  format: 'console' | 'html' = 'console',
) {
  const data = tables(trend)
  const title = `${trend.platform} · ${trend.builds.length} builds · by ${trend.by}`
  const note =
    'N/A = inventory unavailable · — = absent · Growth requires two consecutive increases.'

  if (format === 'console') {
    return [
      title,
      note,
      ...data.map(({ title: heading, headers, rows }) =>
        [heading, ...[headers, ...rows].map(cells => cells.join('  '))].join(
          '\n',
        ),
      ),
    ].join('\n\n')
  }

  const sections = data.map(
    ({ title: heading, headers, rows }) =>
      `<section><h2>${heading} <small>${rows.length}</small></h2>${rows.length ? `<div class="scroll"><table><thead>${row(headers, 'th')}</thead><tbody>${rows.map(cells => row(cells, 'td')).join('')}</tbody></table></div>` : '<p>No entries</p>'}</section>`,
  )

  return trendPage(trend, escapeHtml(title), note, sections.join(''))
}

/**
 * Expand risk occurrences with their one-based build numbers.
 * @param builds - Chronological measurements.
 * @returns Summary and location rows.
 */
function buildRows(builds: TrendBuild[]) {
  const issues: Row[] = []
  const history = builds.map(
    (
      {
        label,
        risks,
        totalBytes,
        files,
        hasFileSizes,
        dependencies,
        build: meta,
      },
      index,
    ) => {
      for (const [state, items] of Object.entries(risks)) {
        for (const item of items) {
          issues.push([
            index + 1,
            state,
            item.severity,
            item.rule,
            item.feature,
            `${item.file}:${item.line}:${item.column}`,
          ])
        }
      }

      return [
        index + 1,
        label,
        totalBytes,
        files,
        risks.initial.length + risks.added.length + risks.persistent.length,
        risks.added.length,
        risks.persistent.length,
        risks.resolved.length,
        ...labels(meta),
        hasFileSizes ? 'Yes' : 'No',
        dependencies ? 'Yes' : 'No',
      ]
    },
  )

  return {
    history,
    issues,
  }
}

/**
 * Keep missing metadata visible in the summary.
 * @param meta - Optional build identifiers.
 * @returns Commit, timestamp and release columns.
 */
function labels(meta: TrendBuild['build']) {
  return [meta?.commit ?? '—', meta?.time ?? '—', meta?.version ?? '—']
}
