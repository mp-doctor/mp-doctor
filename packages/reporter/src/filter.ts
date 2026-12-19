import type { Report, ReportOptions } from '@mp-doctor/types'
import {
  checkReportVersion,
  REPORT_SCHEMA_VERSION,
} from '../../../internal/report'

/**
 * Severity order used by the minimum severity filter.
 */
const SEVERITY_RANK = { info: 0, warn: 1, error: 2 }

/**
 * Keep the original totals and failure status when hiding findings for display.
 * @param result - Complete scan results.
 * @param filter - Visibility settings shared by every report format.
 * @returns Report containing only the requested findings.
 */
export function filterReport(result: Report, filter: ReportOptions): Report {
  checkReportVersion(result)
  const findings = result.findings.filter(
    item =>
      (filter.origin === undefined ||
        (item.dependency !== undefined) === (filter.origin === 'dependency')) &&
      (filter.includeSupported !== false || item.status !== 'supported') &&
      (filter.includeGuarded !== false || !item.guarded) &&
      (filter.includeExisting !== false || !item.existing) &&
      SEVERITY_RANK[item.severity] >=
        SEVERITY_RANK[filter.minSeverity ?? 'info'],
  )

  return {
    ...result,
    schemaVersion: REPORT_SCHEMA_VERSION,
    findings,
  }
}
