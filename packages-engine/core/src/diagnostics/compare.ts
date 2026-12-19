import type {
  Finding,
  MeasurementChange,
  ReportComparison,
  SizeChange,
  ReportSnapshot,
} from '@mp-doctor/types'
import { checkReportVersion } from '../../../../internal/report'
import { fingerprint } from './baseline'
import { dependencyName } from './location'

/**
 * Keep the direction of all changes consistent across output formats.
 * @param previous - Earlier measurement.
 * @param current - Later measurement.
 * @returns Both values and their signed difference.
 */
function change(previous: number, current: number): MeasurementChange {
  return {
    previous,
    current,
    delta: current - previous,
  }
}

/**
 * Compare complete inventories only. The largest files list omits smaller files and cannot establish removals.
 * @param previous - Earlier inventory if collected.
 * @param current - Later inventory if collected.
 * @returns Changed entries in descending magnitude or undefined for missing inventories.
 */
function inventoryChanges(
  previous: Inventory | undefined,
  current: Inventory | undefined,
) {
  if (!previous || !current) {
    return undefined
  }

  function index(items: Inventory) {
    return new Map(
      items.map(item => ['file' in item ? item.file : item.name, item.bytes]),
    )
  }

  const before = index(previous)
  const after = index(current)
  const changes: SizeChange[] = []

  for (const name of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(name)
    const next = after.get(name)

    if (old === next) {
      continue
    }

    let status: SizeChange['status'] = 'changed'

    if (old === undefined) {
      status = 'added'
    } else if (next === undefined) {
      status = 'removed'
    }

    changes.push({
      name,
      status,
      ...change(old ?? 0, next ?? 0),
    })
  }

  return changes.toSorted((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
}

/**
 * Attribute growth to new paths and expanding files, accounting for offsetting reductions.
 * @param changes - Complete file differences sorted by absolute delta.
 * @returns Positive contributors ranked by net bytes without counting npm files twice.
 */
function growthDrivers(changes: SizeChange[]) {
  const drivers: NonNullable<ReportComparison['growthDrivers']> = []
  // Keep npm names and application paths in separate namespaces.
  const groups = Map.groupBy(changes, item => dependencyName(item.name) ?? item)

  for (const [key, items] of groups) {
    const largestIncrease = items.find(item => item.delta > 0)

    if (!largestIncrease) {
      continue
    }

    let addedBytes = 0
    let expandedBytes = 0
    let reducedBytes = 0

    for (const item of items) {
      if (item.delta < 0) {
        reducedBytes -= item.delta
      } else if (item.status === 'added') {
        addedBytes += item.delta
      } else {
        expandedBytes += item.delta
      }
    }

    const delta = addedBytes + expandedBytes - reducedBytes

    if (delta > 0) {
      drivers.push({
        kind: typeof key === 'string' ? 'dependency' : 'file',
        name: typeof key === 'string' ? key : key.name,
        delta,
        addedBytes,
        expandedBytes,
        reducedBytes,
        largestIncrease,
      })
    }
  }

  return drivers.toSorted((a, b) => b.delta - a.delta)
}

/**
 * Only identity and selected bytes participate in an inventory comparison.
 */
type Inventory =
  | { file: string; bytes: number }[]
  | { name: string; bytes: number }[]

/**
 * Sum package bytes for reports with or without a sizeAnalysis field.
 * @param packages - Sizes by package root.
 * @returns Total selected bytes.
 */
function total(packages: Record<string, number>) {
  return Object.values(packages).reduce((sum, bytes) => sum + bytes, 0)
}

/**
 * Pair identical severities first so reordering repeated occurrences cannot create false changes.
 * @param previous - Earlier findings in scan order.
 * @param current - Later findings in scan order.
 * @returns Unmatched occurrences, severity changes and the count of unchanged risks.
 */
function compareRisks(previous: Finding[], current: Finding[]) {
  const risks = previous
    .filter(item => item.severity !== 'info')
    .map(item => ({
      item,
      key: fingerprint(item),
    }))
  const remaining = new Set(risks)
  // Reverse buckets so pop consumes earlier occurrences first without shifting long arrays.
  const matches = Map.groupBy(
    risks.toReversed(),
    ({ item, key }) => key + item.severity,
  )
  const pending: typeof risks = []

  for (const item of current) {
    if (item.severity === 'info') {
      continue
    }

    const key = fingerprint(item)
    const match = matches.get(key + item.severity)?.pop()

    if (match) {
      remaining.delete(match)
    } else {
      pending.push({ item, key })
    }
  }

  const unchanged = risks.length - remaining.size
  const other = Map.groupBy([...remaining].toReversed(), entry => entry.key)
  const added: Finding[] = []
  const changed: ReportComparison['changed'] = []

  for (const { item, key } of pending) {
    const match = other.get(key)?.pop()

    if (match) {
      remaining.delete(match)
      changed.push({ previous: match.item, current: item })
    } else {
      added.push(item)
    }
  }

  return {
    added,
    changed,
    unchanged,
    resolved: [...remaining].map(entry => entry.item),
  }
}

/**
 * Count visible risks directly from both snapshots. Severity changes affect totals
 * even when the occurrence is not new.
 * @param previous - Base branch report.
 * @param current - Proposed build.
 * @returns Comparable totals and optimization candidates from the proposed build.
 */
function overview(previous: ReportSnapshot, current: ReportSnapshot) {
  const before = previous.sizeAnalysis?.duplicateBytes
  const after = current.sizeAnalysis?.duplicateBytes
  const recommendations = current.sizeAnalysis?.recommendations

  function count(severity: 'warn' | 'error') {
    return change(
      previous.findings.filter(item => item.severity === severity).length,
      current.findings.filter(item => item.severity === severity).length,
    )
  }

  return {
    riskCounts: { error: count('error'), warn: count('warn') },
    ...(before !== undefined &&
      after !== undefined && { duplicateBytes: change(before, after) }),
    ...(recommendations && { recommendations }),
  }
}

/**
 * Compare saved occurrences on the same platform using baseline fingerprints.
 * @param previous - Earlier report, preferably without display filters.
 * @param current - Later report with comparable scan settings.
 * @returns Risk changes and signed file and package size differences.
 * @example
 * ```typescript
 * import { analyze, compareReports } from '@mp-doctor/core'
 * import { wechat } from '@mp-doctor/platform-wechat'
 * const diff = compareReports(analyze(wechat, { outDir: 'old' }), analyze(wechat, { outDir: 'new' }))
 * console.log(diff.added.length, diff.totalBytes.delta)
 * ```
 */
export function compareReports(
  previous: ReportSnapshot,
  current: ReportSnapshot,
): ReportComparison {
  checkReportVersion(previous)
  checkReportVersion(current)

  if (previous.platform !== current.platform) {
    throw new Error(
      `Cannot compare different platforms: ${previous.platform} and ${current.platform}`,
    )
  }

  const fileSizeChanges = inventoryChanges(
    previous.sizeAnalysis?.fileSizes,
    current.sizeAnalysis?.fileSizes,
  )
  const dependencySizeChanges = inventoryChanges(
    previous.sizeAnalysis?.dependencies,
    current.sizeAnalysis?.dependencies,
  )
  const before = new Map(Object.entries(previous.packages))
  const after = new Map(Object.entries(current.packages))
  const names = new Set([...before.keys(), ...after.keys()])

  return {
    ...overview(previous, current),
    platform: current.platform,
    targets: { previous: previous.targets, current: current.targets },
    files: change(previous.files, current.files),
    totalBytes: change(total(previous.packages), total(current.packages)),
    packages: Object.fromEntries(
      [...names].map(name => [
        name,
        change(before.get(name) ?? 0, after.get(name) ?? 0),
      ]),
    ),
    ...(fileSizeChanges && {
      fileSizeChanges,
      growthDrivers: growthDrivers(fileSizeChanges),
    }),
    ...(dependencySizeChanges && { dependencySizeChanges }),
    ...compareRisks(previous.findings, current.findings),
  }
}
