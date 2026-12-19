import type { Targets } from './config'

/**
 * Project rules use a dedicated namespace.
 */
export type CustomRuleId = `custom/${string}`

/**
 * Text and project information passed to custom rules for each file.
 */
export interface CustomRuleContext {
  /**
   * Path relative to the build directory with forward slashes.
   */
  file: string
  /**
   * File contents with the leading BOM removed.
   */
  code: string
  /**
   * Current subpackage root, or an empty string for the main package.
   */
  package: string
  /**
   * Resolved minimum versions.
   */
  targets: Readonly<Targets>
}

/**
 * @deprecated Use CustomRuleContext for customRules callbacks.
 */
export type RuleContext = CustomRuleContext

/**
 * Project rule active during this scan.
 */
export interface CustomRule {
  /**
   * Unique ID prefixed with custom/.
   */
  id: CustomRuleId
  /**
   * Default feature name.
   */
  feature: string
  /**
   * Suggested fix.
   */
  suggestion: string
  /**
   * Check a text artifact synchronously and return an empty array if there are no matches.
   *
   * @param context - Current file and target environments.
   * @returns Matches in order of occurrence.
   */
  check: (context: CustomRuleContext) => readonly RuleMatch[]
}

/**
 * A single match returned by a custom rule.
 */
export interface RuleMatch {
  /**
   * Zero-based UTF-16 offset that may point to the end of the file.
   */
  offset: number
  /**
   * Specific feature matched, defaulting to the rule name.
   */
  feature?: string
  /**
   * Whether a guard or fallback implementation is present.
   *
   * @default false
   */
  guarded?: boolean
  /**
   * Confidence in this match.
   *
   * @default 'high'
   */
  confidence?: 'high' | 'medium'
}
