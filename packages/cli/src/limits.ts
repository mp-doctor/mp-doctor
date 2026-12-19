import process from 'node:process'
import type { MeasurementChange, ReportComparison } from '@mp-doctor/types'
import * as v from 'valibot'
import { textOption } from './arguments'

/**
 * Restore numeric tokens by occurrence. The CLI parser converts literals such
 * as 1e3 to numbers, which would bypass the decimal-only growth grammar.
 * @param flag - Repeatable long option with its leading dashes.
 * @returns Ordered defaults and exact overrides in their original notation.
 */
function scopedOption(flag: string) {
  return v.exactOptional(
    v.pipe(
      v.array(v.union([v.string(), v.number()])),
      v.transform(values => {
        const raw: string[] = []

        for (const [index, token] of process.argv.entries()) {
          if (token === flag) {
            raw.push(process.argv[index + 1] ?? '')
          } else if (token.startsWith(`${flag}=`)) {
            raw.push(token.slice(flag.length + 1))
          }
        }

        return values.map((value, index) =>
          typeof value === 'number' ? (raw[index] ?? String(value)) : value,
        )
      }),
    ),
  )
}

/**
 * Validate all limits even if the comparison contains no subpackages.
 */
export const comparisonOptions = v.object({
  json: v.optional(v.boolean(), false),
  html: v.optional(v.boolean(), false),
  markdown: v.optional(v.boolean(), false),
  maxNewErrors: textOption('--max-new-errors'),
  maxNewWarnings: textOption('--max-new-warnings'),
  maxMainGrowth: textOption('--max-main-growth'),
  maxSubpackageGrowth: scopedOption('--max-subpackage-growth'),
  maxFileGrowth: scopedOption('--max-file-growth'),
  maxDependencyGrowth: scopedOption('--max-dependency-growth'),
  maxTotalGrowth: textOption('--max-total-growth'),
})

/**
 * Convert binary size units or percentages to whole bytes without rounding up.
 * @param input - Nonnegative size or relative limit.
 * @returns Maximum permitted increase for a given previous byte count.
 */
function growth(input: string) {
  const match = /^(\d+)(?:\.(\d+))?(b|[kmg]i?b|%)?$/i.exec(input)

  // Bound decimal precision before constructing arbitrary-precision integers.
  if (!match || input.length > 40) {
    throw new Error(`Invalid growth limit: ${input}`)
  }

  const [, whole, fraction = '', suffix = 'B'] = match
  const unit = suffix.toUpperCase().replace('IB', 'B')
  const numerator = BigInt(`${whole}${fraction}`)
  const scale = 10n ** BigInt(fraction.length)
  const multiplier =
    unit === '%' ? 1 : 1024 ** ['B', 'KB', 'MB', 'GB'].indexOf(unit)

  if (unit !== '%' && (numerator * BigInt(multiplier)) % scale !== 0n) {
    throw new Error('Growth limits must resolve to whole bytes')
  }

  return (previous: number) => {
    // A zero baseline permits no increase under a percentage limit.
    const bytes =
      unit === '%'
        ? (numerator * BigInt(previous)) / (100n * scale)
        : (numerator * BigInt(multiplier)) / scale

    if (bytes > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error('Growth limit exceeds the safe integer range')
    }

    return Number(bytes)
  }
}

/**
 * Apply every requested limit independently to unmatched findings and signed growth.
 * @param diff - Comparison before presentation filters.
 * @param options - Validated command flags.
 * @returns Ordered checks to include in the requested output.
 */
export function compareLimits(
  diff: ReportComparison,
  options: v.InferOutput<typeof comparisonOptions>,
) {
  const checks: NonNullable<ReportComparison['checks']> = []

  function record(metric: string, actual: number, limit: number) {
    checks.push({ metric, actual, limit, passed: actual <= limit })
  }

  function count(
    input: string | undefined,
    severity: 'warn' | 'error',
    label: string,
  ) {
    if (input === undefined) {
      return
    }

    record(
      label,
      diff.added.filter(item => item.severity === severity).length,
      countLimit(input),
    )
  }

  function size(
    input: string | undefined,
    label: string,
    change: MeasurementChange,
  ) {
    if (input !== undefined) {
      record(label, change.delta, growth(input)(change.previous))
    }
  }

  count(options.maxNewErrors, 'error', 'New errors')
  count(options.maxNewWarnings, 'warn', 'New warnings')
  size(
    options.maxMainGrowth,
    'Main growth (B)',
    diff.packages[''] ?? { previous: 0, current: 0, delta: 0 },
  )

  scopedLimits(
    'Subpackage',
    options.maxSubpackageGrowth,
    () => subpackages(diff),
    record,
  )
  scopedLimits(
    'File',
    options.maxFileGrowth,
    () => diff.fileSizeChanges,
    record,
  )
  scopedLimits(
    'Dependency',
    options.maxDependencyGrowth,
    () => diff.dependencySizeChanges,
    record,
  )

  size(options.maxTotalGrowth, 'Total growth (B)', diff.totalBytes)

  return checks
}

/**
 * Split at the last equals sign so generated paths can contain equals signs.
 * @param inputs - Global allowance and exact name overrides for one scope.
 * @returns Parsed allowances keyed by name, with an empty key for the default.
 */
function allowances(inputs: string[]) {
  const rules = new Map<string, ReturnType<typeof growth>>()

  for (const input of inputs) {
    const delimiter = input.lastIndexOf('=')
    const key = delimiter < 0 ? '' : input.slice(0, delimiter)

    if (delimiter === 0 || rules.has(key)) {
      throw new Error(`Invalid or repeated growth limit: ${input}`)
    }

    const resolve = growth(input.slice(delimiter + 1))

    // Validate absolute limits even if both inventories are empty.
    resolve(0)
    rules.set(key, resolve)
  }

  return rules
}

/**
 * Unchanged entries cannot exceed a nonnegative growth allowance. Missing
 * inventories cannot establish a passing check.
 * @param label - Scope name displayed by comparison reporters.
 * @param inputs - Repeated limits for this scope.
 * @param changes - Lazily read the corresponding complete comparison.
 * @param record - Add a check with the resolved byte allowance.
 */
function scopedLimits(
  label: string,
  inputs: string[] | undefined,
  changes: () => (MeasurementChange & { name: string })[] | undefined,
  record: (metric: string, actual: number, limit: number) => void,
) {
  if (inputs === undefined) {
    return
  }

  const rules = allowances(inputs)
  const entries = changes()

  if (!entries) {
    throw new Error(
      `${label} growth requires both reports to include ${label === 'File' ? 'file sizes (--include-file-sizes)' : 'dependency sizes'}`,
    )
  }

  for (const item of entries) {
    const resolve = rules.get(item.name) ?? rules.get('')

    if (resolve) {
      record(
        `${label} ${item.name} growth (B)`,
        item.delta,
        resolve(item.previous),
      )
    }
  }
}

/**
 * Keep the main package outside the per-root defaults.
 * @param diff - All compared package measurements.
 * @returns Named subpackages, including unchanged and removed roots.
 */
function subpackages(diff: ReportComparison) {
  return Object.entries(diff.packages)
    .filter(([name]) => name)
    .map(([name, { previous, current, delta }]) => ({
      name,
      previous,
      current,
      delta,
    }))
}

/**
 * Reject signed, fractional and unsafe thresholds for diagnostic counts.
 * @param input - Raw occurrence allowance.
 * @returns Exact nonnegative count.
 */
function countLimit(input: string) {
  if (!/^\d+$/.test(input) || !Number.isSafeInteger(Number(input))) {
    throw new Error(`Invalid count limit: ${input}`)
  }

  return Number(input)
}
