import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import type { OutputOptions, Report } from '@mp-doctor/types'
import { REPORT_FILES } from '../../../internal/report'
import { formatConsoleReport } from './console'
import { filterReport } from './filter'
import { renderHtmlReport } from './html/render'
import { formatJson } from './json'
import { formatFixPrompt } from './prompt'
import { sarif } from './sarif'

/**
 * Filter only displayed entries and retain the project-wide baseline, summary, and failure status.
 * @param result - Original analysis results.
 * @param resolved - Output paths and filter options.
 * @param print - Terminal output function.
 * @example
 * ```typescript
 * import { writeReport } from '@mp-doctor/reporter'
 * import { analyze } from '@mp-doctor/core'
 * import { wechat } from '@mp-doctor/platform-wechat'
 * analyze(wechat, { reports: ['html'] }, writeReport)
 * ```
 */
export function writeReport(
  result: Report,
  resolved: OutputOptions,
  print: (message: string) => void = message =>
    process.stdout.write(`${message}\n`),
) {
  const { reports, reportDir, reportOptions: filter = {} } = resolved
  const report = filterReport(result, filter)

  if (reports.includes('console')) {
    print(formatConsoleReport(report))
  }

  if (reports.some(name => name !== 'console')) {
    mkdirSync(reportDir, { recursive: true })
  }

  if (reports.includes('json')) {
    writeFileSync(join(reportDir, REPORT_FILES.json), formatJson(report))
  }

  if (reports.includes('sarif')) {
    writeFileSync(
      join(reportDir, REPORT_FILES.sarif),
      formatJson(sarif(report, resolved)),
    )
  }

  if (reports.includes('prompt')) {
    writeFileSync(
      join(reportDir, REPORT_FILES.prompt),
      formatFixPrompt(report, filter.prompt),
    )
  }

  if (reports.includes('html')) {
    writeFileSync(join(reportDir, REPORT_FILES.html), renderHtmlReport(report))
  }
}
