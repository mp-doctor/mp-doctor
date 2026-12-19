import type { RuleDefinition } from '@mp-doctor/types'
import { syncResult } from './sync'

/**
 * Check whether the options are a mergeable object.
 * @param value - Configured options.
 * @returns Whether the value can be merged by key.
 */
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Check object keys and types against defaults when the rule has no custom validator.
 * @param defaults - Default options declared by the rule.
 * @param value - Merged options.
 * @returns Whether the options match the structure of the defaults.
 */
function matchesDefaults(defaults: unknown, value: unknown): boolean {
  if (record(defaults) && record(value)) {
    // Merge objects by top-level key. Replacement nested objects must still include all required fields.
    return (
      Object.keys(defaults).length === Object.keys(value).length &&
      Object.entries(value).every(
        ([key, item]) =>
          Object.hasOwn(defaults, key) && matchesDefaults(defaults[key], item),
      )
    )
  }

  if (defaults === null || value === null) {
    return defaults === value
  }

  return (
    typeof defaults === typeof value &&
    Array.isArray(defaults) === Array.isArray(value)
  )
}

/**
 * Merge object options by top-level key to keep hooks from changing defaults used by later scans.
 * @param defaults - Rule defaults.
 * @param value - Options supplied by the current configuration.
 * @returns Merged options.
 */
function mergeOptions(defaults: unknown, value: unknown) {
  if (value === undefined) {
    return structuredClone(defaults)
  }

  if (!record(defaults)) {
    return value
  }

  if (!record(value)) {
    throw new Error('Invalid rule options')
  }

  return {
    ...structuredClone(defaults),
    ...value,
  }
}

/**
 * Merge and validate rule options before running hooks.
 * @param rule - Rule definition.
 * @param value - User-supplied options.
 * @returns Options passed to the rule.
 * @example
 * ```typescript
 * import { ruleOptions } from '@mp-doctor/rule-sdk/runtime'
 * import { rules } from '@mp-doctor/rules'
 * ruleOptions(rules['js/no-intl'])
 * ```
 */
export function ruleOptions(rule: RuleDefinition, value?: unknown) {
  const defaults = rule.defaultOptions

  if (value !== undefined && !rule.validateOptions && defaults === undefined) {
    throw new Error('This rule does not accept options')
  }

  const result = mergeOptions(defaults, value)
  const valid = rule.validateOptions
    ? syncResult(rule.validateOptions(result), 'validateOptions')
    : value === undefined || matchesDefaults(defaults, result)

  if (!valid) {
    throw new Error('Invalid rule options')
  }

  return result
}
