import type {
  Finding,
  GrowthRun,
  ReportComparison,
  ReportSnapshot,
  ReportTrend,
  SizeChange,
  TrendAxis,
  TrendBuild,
  TrendRisk,
} from '@mp-doctor/types'
import * as v from 'valibot'
import { buildMetadata } from '../../../../internal/build-metadata'
import { checkReportVersion } from '../../../../internal/report'
import { fingerprint } from './baseline'
import { compareReports } from './compare'

/**
 * Sort copies by instant or natural version order. Commit hashes carry no ordering information.
 * @param reports - Saved scans in caller order.
 * @param by - Field to display.
 * @returns Labeled input references in display order.
 */
function timeline(reports: readonly ReportSnapshot[], by: TrendAxis) {
  const entries = reports.map((report, index) => {
    checkReportVersion(report)
    const label = by === 'input' ? `#${index + 1}` : report.build?.[by]

    if (label === undefined || label.trim() === '') {
      throw new Error(`Report #${index + 1} requires build.${by}`)
    }

    if (by === 'time' && !v.is(buildMetadata.entries.time, label)) {
      throw new Error(`Invalid build.time in report #${index + 1}`)
    }

    return {
      report,
      label,
    }
  })

  if (by === 'time') {
    return entries.toSorted((a, b) => Date.parse(a.label) - Date.parse(b.label))
  }

  if (by === 'version') {
    const collator = new Intl.Collator('en', { numeric: true })

    return entries.toSorted((a, b) => collator.compare(a.label, b.label))
  }

  return entries
}

/**
 * Retain the identity and location without embedding code excerpts.
 * @param item - Visible diagnostic occurrence.
 * @returns Compact risk for historical display.
 */
function risk(item: Finding): TrendRisk {
  const { file, line, column } = item.source ?? item

  return {
    fingerprint: fingerprint(item),
    rule: item.rule,
    feature: item.feature,
    severity: item.severity,
    file,
    line,
    column,
  }
}

/**
 * Reuse comparison matching, including its priority for equal severities.
 * @param report - Current scan.
 * @param diff - Changes from the preceding scan, absent at the start.
 * @returns Disjoint occurrence groups for this step.
 */
function classify(
  report: ReportSnapshot,
  diff?: ReportComparison,
): TrendBuild['risks'] {
  const visible = report.findings.filter(item => item.severity !== 'info')
  const added = Map.groupBy(diff?.added ?? [], item => item)

  return {
    initial: diff ? [] : visible.map(risk),
    added: diff?.added.map(risk) ?? [],
    persistent: diff
      ? visible.filter(item => !added.get(item)?.pop()).map(risk)
      : [],
    resolved: diff?.resolved.map(risk) ?? [],
  }
}

/**
 * Expire paths on a gap, removal, plateau or decrease. Publish each run once on its second increase.
 * @param kind - Inventory namespace.
 * @param growth - Runs retained for the full history.
 * @returns A recorder for each adjacent pair in order.
 */
function recorder(kind: GrowthRun['kind'], growth: GrowthRun[]) {
  let active = new Map<string, GrowthRun>()

  return (end: number, changes?: SizeChange[]) => {
    const next = new Map<string, GrowthRun>()

    for (const { name, status, previous, current, delta } of changes ?? []) {
      if (status !== 'changed' || delta <= 0) {
        continue
      }

      const run = active.get(name) ?? {
        kind,
        name,
        start: end - 1,
        end,
        previous,
        current,
        delta,
      }

      run.end = end
      run.current = current
      run.delta = current - run.previous
      next.set(name, run)

      if (end - run.start === 2) {
        growth.push(run)
      }
    }

    active = next
  }
}

/**
 * Summarize consecutive builds of one platform without changing caller order.
 * @param reports - At least two scans with comparable scope.
 * @param by - Input order, commit labels, timestamp or natural version order.
 * @returns Build measurements, risk transitions and sustained growth.
 * @example
 * ```typescript
 * import { analyzeTrend } from '@mp-doctor/core'
 * const history = analyzeTrend([previous, current], 'commit')
 * ```
 */
export function analyzeTrend(
  reports: readonly ReportSnapshot[],
  by: TrendAxis = 'input',
): ReportTrend {
  const first = reports[0]

  if (!first || reports.length < 2) {
    throw new Error('Trend requires at least two reports')
  }

  const builds: TrendBuild[] = []
  const growth: GrowthRun[] = []
  const files = recorder('file', growth)
  const dependencies = recorder('dependency', growth)
  let previous: ReportSnapshot | undefined

  for (const { report, label } of timeline(reports, by)) {
    const diff = previous ? compareReports(previous, report) : undefined
    const end = builds.length + 1

    files(end, diff?.fileSizeChanges)
    dependencies(end, diff?.dependencySizeChanges)
    builds.push(measure(report, label, diff))
    previous = report
  }

  return {
    platform: first.platform,
    by,
    builds,
    growth: growth.toSorted((a, b) => b.delta - a.delta),
  }
}

/**
 * Project one scan without retaining full file contents or inventories.
 * @param report - Saved scan.
 * @param label - Display value for this axis.
 * @param diff - Changes since the previous scan.
 * @returns Measurements and visible risk groups.
 */
function measure(
  report: ReportSnapshot,
  label: string,
  diff?: ReportComparison,
): TrendBuild {
  const inventory = report.sizeAnalysis?.dependencies

  return {
    label,
    ...(report.build && { build: report.build }),
    files: report.files,
    targets: report.targets,
    packages: report.packages,
    totalBytes: Object.values(report.packages).reduce(
      (sum, value) => sum + value,
      0,
    ),
    ...(inventory && {
      dependencies: Object.fromEntries(
        inventory.map(item => [item.name, item.bytes]),
      ),
    }),
    hasFileSizes: report.sizeAnalysis?.fileSizes !== undefined,
    risks: classify(report, diff),
  }
}
