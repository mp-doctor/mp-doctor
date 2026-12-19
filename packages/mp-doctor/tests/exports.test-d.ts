import { runCli } from '@mp-doctor/cli'
import { parseReportReferences, parseReportSnapshot } from '@mp-doctor/core'
import { writeReport, formatComparison } from '@mp-doctor/reporter'
import {
  analyze,
  compareReports,
  parseReportSnapshot as parseSnapshot,
  parseReportReferences as parseReferences,
} from 'mp-doctor'
import type {
  OutputOptions,
  Report,
  ReportSnapshot,
  Reference,
  platforms,
} from 'mp-doctor'

declare const data: unknown
declare const output: OutputOptions
const report: Report = analyze()
const snapshot: ReportSnapshot = parseSnapshot(data)

parseReportSnapshot satisfies typeof parseSnapshot
parseReportReferences satisfies typeof parseReferences
parseReferences(data) satisfies Reference[]
runCli satisfies (registry?: typeof platforms) => Promise<void>
writeReport(report, output)
formatComparison(compareReports(snapshot, report), 'html') satisfies string
formatComparison(compareReports(snapshot, report), 'markdown') satisfies string
// @ts-expect-error Comparison snapshots lack the full summary used by the reporter.
writeReport(snapshot, output)
// @ts-expect-error Unknown schema versions cannot be used as current reports.
compareReports({ ...snapshot, schemaVersion: 2 }, report)
