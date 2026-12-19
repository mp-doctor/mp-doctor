import type { HostApi } from '@mp-doctor/types'
import samples from './runtime.json' with { type: 'json' }

/**
 * JavaScript rules whose globals are checked by the native runtime probe.
 */
export const legacyRules = new Map([
  ['fetch', 'js/fetch'],
  ['TextEncoder', 'js/text-encoder'],
  ['TextDecoder', 'js/text-decoder'],
  ['AbortController', 'js/abort-controller'],
  ['URL', 'js/url'],
  ['structuredClone', 'js/structured-clone'],
])

/**
 * Protocol 2 adds constructor checks while retaining the original exercises.
 */
export const probeRules = new Map([
  ...legacyRules,
  ['WeakRef', 'js/weak-ref'],
  ['AggregateError', 'js/aggregate-error'],
])

/**
 * Fields used for grouping after validation by the offline importer.
 */
interface Observation {
  /**
   * Only the current probe protocol has comparable outcomes.
   */
  schema: number
  /**
   * Requires confirmation on a physical device.
   */
  environment: string
  /**
   * Built-in platform ID.
   */
  platform: string
  /**
   * Exact base library version from the client.
   */
  sdk: string
  /**
   * Native mobile operating system.
   */
  os: string
  /**
   * Independent probe outcomes keyed by JavaScript identifier.
   */
  checks: Record<string, string>
}

/**
 * Require both mobile operating systems and unanimous results for each API.
 * @param rows - All device records for one platform and exact library version.
 * @returns Rule statuses without extrapolating minimum versions.
 */
function consensus(rows: Observation[]) {
  const result: Record<string, 'supported' | 'unsupported'> = {}

  for (const [name, rule] of probeRules) {
    const measured = rows.filter(row => Object.hasOwn(row.checks, name))
    const systems = new Set(measured.map(row => row.os))

    if (systems.has('ios') && systems.has('android')) {
      if (measured.every(row => row.checks[name] === 'pass')) {
        result[rule] = 'supported'
      } else if (measured.every(row => row.checks[name] === 'absent')) {
        result[rule] = 'unsupported'
      }
    }
  }

  return result
}

/**
 * Keep evidence separate from documented version thresholds.
 * @param platform - Adapter identifier.
 * @param records - Validated device observations, including conflicting samples.
 * @returns Exact SDK versions mapped to rule outcomes.
 */
export function runtimeSupport(
  platform: string,
  records: Observation[] = samples,
): NonNullable<HostApi['globalSamples']> {
  const groups = Map.groupBy(
    records.filter(
      row =>
        row.platform === platform &&
        (row.schema === 1 || row.schema === 2) &&
        row.environment === 'device',
    ),
    row => row.sdk,
  )

  return Object.fromEntries(
    Array.from(groups, ([sdk, rows]) => [sdk, consensus(rows)]),
  )
}
