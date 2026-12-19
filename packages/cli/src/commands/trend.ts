import process from 'node:process'
import { analyzeTrend, parseReportSnapshot } from '@mp-doctor/core'
import type { cac } from 'cac'
import * as v from 'valibot'
import { readReport } from '../report'

/**
 * Read historical scans independently of the current project and its configuration.
 * @param cli - Command registry for this invocation.
 */
export function registerTrend(cli: ReturnType<typeof cac>) {
  cli
    .command('trend <...reports>', 'Analyze two or more saved JSON reports')
    .option(
      '--by <axis>',
      'Timeline labels and order (input, commit, time, version)',
    )
    .option('--html', 'Print a standalone HTML trend report')
    .option('--json', 'Print structured history')
    .action(async (paths: string[], raw: unknown) => {
      const { by, json, html } = v.parse(
        v.object({
          by: v.optional(
            v.picklist(['input', 'commit', 'time', 'version']),
            'input',
          ),
          json: v.optional(v.boolean(), false),
          html: v.optional(v.boolean(), false),
        }),
        raw,
      )

      if (json && html) {
        throw new Error('Choose only one of --json or --html')
      }

      const trend = analyzeTrend(
        paths.map(path => readReport(path, parseReportSnapshot)),
        by,
      )
      const { formatTrend } = await import('@mp-doctor/reporter')
      const output = json
        ? JSON.stringify(trend, null, 2)
        : formatTrend(trend, html ? 'html' : 'console')

      process.stdout.write(`${output}\n`)
    })
}
