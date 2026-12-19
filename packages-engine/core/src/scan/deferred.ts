import { syncResult } from '@mp-doctor/rule-sdk/runtime'
import type { Finding, PlatformContext } from '@mp-doctor/types'
import type { ScanCache } from './incremental'

/**
 * Bound provisional diagnostics in bundles that call the same module many times.
 * Further lookups populate the export index immediately.
 */
const MAX_PENDING_FINDINGS = 2048

/**
 * Preserve reporting order without retaining the emitter or syntax tree.
 * The build cache stores the same finding objects until the scan commits.
 * @param selected - Files selected for analysis, including any restored from cache.
 * @param cache - Previous entries can bypass the main script visit.
 * @returns Ordered findings, a conditional collector and the final rejection set.
 */
export function createFindingBuffer(
  selected: ReadonlySet<string>,
  cache?: ScanCache,
) {
  const findings: Finding[] = []
  const conditionByFinding = new Map<Finding, () => boolean>()
  const deferScript: NonNullable<PlatformContext['deferScript']> = (
    _,
    file,
    test,
    report,
  ) => {
    if (
      !selected.has(file) ||
      cache?.mayRestore(file) === true ||
      conditionByFinding.size >= MAX_PENDING_FINDINGS
    ) {
      return false
    }

    const start = findings.length

    syncResult(report(), `Conditional report for ${file}`)

    for (let i = start; i < findings.length; i++) {
      const finding = findings[i]

      if (finding) {
        conditionByFinding.set(finding, test)
      }
    }

    return true
  }

  function resolve() {
    const discarded = new Set<Finding>()

    for (const [finding, test] of conditionByFinding) {
      if (!syncResult(test(), `Conditional check for ${finding.file}`)) {
        discarded.add(finding)
      }
    }

    return {
      rejected: discarded,
      kept: discarded.size
        ? findings.filter(item => !discarded.has(item))
        : findings,
    }
  }

  return {
    findings,
    deferScript,
    resolve,
  }
}
