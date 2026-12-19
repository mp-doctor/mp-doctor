import { posix } from 'node:path'
import type { Finding, IgnoreResult, RuleId } from '@mp-doctor/types'
import type { ResolvedOptions } from '../config/resolve'

/**
 * Cache glob decisions per artifact because a bundle may emit thousands of findings.
 * @param files - Slash-separated patterns relative to the output directory.
 * @returns Predicate for generated paths.
 */
function matcher(files: string[]) {
  const matches = new Map<string, boolean>()

  return (file: string) => {
    const previous = matches.get(file)

    if (previous !== undefined) {
      return previous
    }

    const result = files.some(pattern => posix.matchesGlob(file, pattern))

    matches.set(file, result)

    return result
  }
}

/**
 * Track every configured rule separately so unused exceptions remain visible.
 * @param policies - Ordered ignore entries.
 * @returns Audit rows and a predicate that charges a finding to its first live match.
 */
function createIgnores(policies: NonNullable<ResolvedOptions['ignores']>) {
  const today = new Date().toISOString().slice(0, 10)
  const ignores: IgnoreResult[] = []
  const entries = policies.flatMap(({ rules, files, ...details }) => {
    const matches = matcher(files)

    return rules.map(rule => {
      const result: IgnoreResult = {
        files: [...files],
        rule,
        ...details,
        count: 0,
        status:
          details.expires !== undefined && details.expires < today
            ? 'expired'
            : 'unused',
      }

      ignores.push(result)

      return {
        matches,
        result,
      }
    })
  })

  function suppress(item: Finding) {
    const entry = entries.find(
      ({ result, matches }) =>
        result.rule === item.rule &&
        result.status !== 'expired' &&
        matches(item.file),
    )

    if (!entry) {
      return false
    }

    entry.result.status = 'applied'
    entry.result.count++

    return true
  }

  return {
    ignores,
    suppress,
  }
}

/**
 * Apply file policies to confirmed findings, including cache hits, before baseline matching.
 * @param findings - Private report copy in scan order.
 * @param options - Global settings and file policies.
 * @param selected - Generated artifacts visited by this scan, excluding package labels.
 * @param levelFor - Resolve overrides using the same glob cache as platform hooks.
 * @returns Visible diagnostics and optional per-rule suppression counts.
 */
export function applyFileRules(
  findings: Finding[],
  options: ResolvedOptions,
  selected: ReadonlySet<string>,
  levelFor: ReturnType<typeof createLevelFilter>,
) {
  if (!options.overrides && !options.ignores) {
    return {
      findings,
    }
  }

  const { ignores, suppress } = createIgnores(options.ignores ?? [])
  const visible: Finding[] = []

  for (const item of findings) {
    const artifact = selected.has(item.file)
    const level = levelFor(item.file, item.rule, item.severity)

    if (level === 'off' || (artifact && suppress(item))) {
      continue
    }

    item.severity = level
    visible.push(item)
  }

  return {
    findings: visible,
    ...(ignores.length > 0 && { ignores }),
  }
}

/**
 * Resolve the last explicit level, keeping automatic downgrades for global settings.
 * @param options - Global levels and ordered overrides.
 * @param selected - Paths that can receive file overrides.
 * @returns Effective severity or off for findings outside a rule's scope.
 */
export function createLevelFilter(
  options: ResolvedOptions,
  selected: ReadonlySet<string>,
) {
  const overrides = (options.overrides ?? []).map(entry => ({
    matches: matcher(entry.files),
    rules: entry.rules,
  }))

  return (file: string, rule: RuleId, severity?: Finding['severity']) => {
    if (selected.has(file)) {
      const override = overrides.findLast(
        entry => entry.rules[rule] !== undefined && entry.matches(file),
      )?.rules[rule]

      if (override) {
        return override
      }
    }

    const global = options.settings.get(rule)

    // Before there is a finding, the configured level determines which rule owns a shared error.
    return global && global.level !== 'off' ? (severity ?? global.level) : 'off'
  }
}
