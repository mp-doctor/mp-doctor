import type { Finding, Report } from '@mp-doctor/types'
import type { ResolvedOptions } from '../config/resolve'

/**
 * Count classified findings and determine whether new risks reach the CI threshold.
 * @param findings - All findings after baseline comparison.
 * @param resolved - Unmatched occurrences from the previous baseline.
 * @param failOn - Minimum severity that fails this scan.
 * @returns Counts by category and failure status.
 */
export function summarize(
  findings: readonly Finding[],
  resolved: number,
  failOn: ResolvedOptions['failOn'],
) {
  const summary: Report['summary'] = {
    info: 0,
    warn: 0,
    error: 0,
    new: 0,
    existing: 0,
    resolved,
  }
  let failed = false

  for (const item of findings) {
    summary[item.severity]++

    if (item.severity === 'info') {
      continue
    }

    if (item.existing) {
      summary.existing++
      continue
    }

    summary.new++

    if (
      failOn === 'warn' ||
      (failOn === 'error' && item.severity === 'error')
    ) {
      failed = true
    }
  }

  return {
    summary,
    failed,
  }
}
