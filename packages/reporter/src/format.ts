import type { Finding, Location, Report } from '@mp-doctor/types'

/**
 * Format file, occurrence and recommendation counts in terminal and HTML reports.
 * @param count - Number of items.
 * @param noun - Singular label with a regular plural.
 * @returns Count followed by the correctly inflected label.
 */
export function countLabel(
  count: number,
  noun: 'file' | 'occurrence' | 'candidate',
) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

/**
 * Format a location that editors can recognize.
 * @param location - File, line, and column.
 * @returns A location that opens directly in an editor.
 */
export function position(location: Location) {
  return `${location.file}:${location.line}:${location.column}`
}

/**
 * Render version comparisons for each target.
 * @param item - A single diagnostic.
 * @returns Targets, support status, and minimum versions.
 */
export function supportText(item: Finding) {
  return (
    Object.entries(item.support)
      .flatMap(([name, entry]) =>
        entry ? [`${name} ${entry.status} ${entry.version ?? '?'}`] : [],
      )
      .join(' · ') || item.status
  )
}

/**
 * Show the execution phase inferred by static analysis and the core-js load status.
 * @param item - Current feature.
 * @returns Context for terminal or HTML output.
 */
export function scriptContext(item: Finding) {
  const labels = {
    module: 'Module initialization',
    'app-launch': 'App launch',
    'page-load': 'Page load',
    function: 'Function call',
  }
  const parts = item.phase ? [labels[item.phase]] : []
  const polyfill = item.polyfill

  if (polyfill?.loaded === true) {
    parts.push(`Loaded ${polyfill.module}`)
  } else if (polyfill && polyfill.requiredBy.length > 0) {
    parts.push(`Add ${polyfill.module} for ${polyfill.requiredBy.join(', ')}`)
  }

  return parts.join(' · ')
}

/**
 * Keep suppression totals and explanations consistent across text and HTML.
 * @param report - Scan result before or after display filters.
 * @returns Plain text lines, empty for reports without ignore entries.
 */
export function ignoreLines(report: Report) {
  const entries = report.ignores ?? []

  if (!entries.length) {
    return []
  }

  return [
    `Ignored ${entries.reduce((sum, item) => sum + item.count, 0)}`,
    ...entries.map(item =>
      [
        item.status,
        item.rule,
        item.files.join(', '),
        countLabel(item.count, 'occurrence'),
        item.expires !== undefined && `Expires ${item.expires} UTC`,
        item.reason,
      ]
        .filter(Boolean)
        .join(' · '),
    ),
  ]
}
