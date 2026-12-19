import process from 'node:process'
import { compareReports, parseReportSnapshot } from '@mp-doctor/core'
import type { cac } from 'cac'
import * as v from 'valibot'
import { compareLimits, comparisonOptions } from '../limits'
import { readReport } from '../report'

/**
 * Compare saved reports without loading the current project's configuration.
 * @param cli - Command registry for this invocation.
 */
export function registerCompare(cli: ReturnType<typeof cac>) {
  cli
    .command(
      'compare <previous> <current>',
      'Compare two JSON reports from the same platform',
    )
    .option('--json', 'Print structured changes')
    .option('--html', 'Print a standalone HTML comparison')
    .option('--markdown', 'Print a GitHub Actions job summary')
    .option('--max-new-errors <count>', 'Maximum added errors')
    .option('--max-new-warnings <count>', 'Maximum added warnings')
    .option(
      '--max-main-growth <limit>',
      'Maximum main package growth in bytes, KB, MB, GB or %',
    )
    .option(
      '--max-subpackage-growth <limit>',
      'Growth per subpackage. Repeat with root=limit for overrides',
      { type: [] },
    )
    .option(
      '--max-file-growth <limit>',
      'Growth per file. Repeat with path=limit for overrides',
      { type: [] },
    )
    .option(
      '--max-dependency-growth <limit>',
      'Growth per npm dependency. Repeat with name=limit for overrides',
      { type: [] },
    )
    .option(
      '--max-total-growth <limit>',
      'Maximum total growth in bytes, KB, MB, GB or %',
    )
    .action(async (previous: string, current: string, raw: unknown) => {
      const options = v.parse(comparisonOptions, raw)
      const { json, html, markdown } = options

      if ([json, html, markdown].filter(Boolean).length > 1) {
        throw new Error('Choose only one of --json, --html or --markdown')
      }

      const diff = compareReports(
        readReport(previous, parseReportSnapshot),
        readReport(current, parseReportSnapshot),
      )
      const checks = compareLimits(diff, options)

      if (checks.length) {
        diff.checks = checks
      }

      const { formatComparison } = await import('@mp-doctor/reporter')
      const format = markdown ? 'markdown' : 'console'
      const text = json
        ? JSON.stringify(diff, null, 2)
        : formatComparison(diff, html ? 'html' : format)

      process.stdout.write(`${text}\n`)

      if (checks.some(check => !check.passed)) {
        process.exitCode = 1
      }
    })
}
