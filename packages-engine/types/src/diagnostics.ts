import type { Targets } from './config'
import type { RuleId } from './rule'

/**
 * Risk severity in the report.
 */
export type Severity = 'info' | 'warn' | 'error'

/**
 * Support status for a single target environment.
 */
export type Support = 'supported' | 'unsupported' | 'partial' | 'unknown'

/**
 * Statically inferred execution context of a JavaScript call.
 */
export type ExecutionPhase = 'module' | 'app-launch' | 'page-load' | 'function'

/**
 * Report locations use one-based lines and columns.
 */
export interface Location {
  /**
   * Relative build path or source path from the source map.
   */
  file: string
  /**
   * Line number in the file.
   */
  line: number
  /**
   * Column number in UTF-16 code units.
   */
  column: number
}

/**
 * An additional artifact involved in the diagnostic, optionally mapped to source.
 */
export interface RelatedLocation extends Location {
  /**
   * Original position from the related artifact's own source map.
   */
  source?: Location
  /**
   * Reason for including this location.
   */
  message?: string
}

/**
 * One feature usage and its diagnostic details.
 */
export interface Finding extends Location {
  /**
   * Additional positions in the order supplied by the rule.
   */
  relatedLocations?: RelatedLocation[]
  /**
   * Rule that matched.
   */
  rule: RuleId
  /**
   * Stable message ID for a plugin match.
   */
  messageId?: string
  /**
   * Feature or specific API name.
   */
  feature: string
  /**
   * Overall support status.
   */
  status: Support
  /**
   * Target environments and their minimum supported versions.
   */
  support: Partial<
    Record<keyof Targets, { status: Support; version: string | null }>
  >
  /**
   * Severity after applying the configuration.
   */
  severity: Severity
  /**
   * Medium confidence for unknown method receivers or support inferred from device samples.
   */
  confidence: 'high' | 'medium'
  /**
   * Whether a capability check, loaded polyfill, or fallback declaration was detected.
   */
  guarded: boolean
  /**
   * Truncated build artifact snippet.
   */
  snippet: string
  /**
   * Numbered excerpt from sourcesContent around the mapped position.
   */
  sourceSnippet?: string
  /**
   * Execution phase of the script feature.
   */
  phase?: ExecutionPhase
  /**
   * core-js module for the built-in method and its load status in this file.
   */
  polyfill?: {
    /**
     * core-js module ID.
     */
    module: string
    /**
     * Whether the module was statically loaded before use.
     */
    loaded: boolean
    /**
     * Browser targets that need this polyfill according to core-js-compat.
     */
    requiredBy: ('ios' | 'chrome')[]
  }
  /**
   * Corresponding source location.
   */
  source?: Location
  /**
   * Third-party package name inferred from the file path.
   */
  dependency?: string
  /**
   * Subpackage root, or an empty string for the main package.
   */
  package: string
  /**
   * Suggestion from the rule.
   */
  suggestion: string
  /**
   * Link to the corresponding MDN or WeChat component documentation.
   */
  url?: string
  /**
   * Whether the baseline already includes this risk.
   */
  existing: boolean
}
