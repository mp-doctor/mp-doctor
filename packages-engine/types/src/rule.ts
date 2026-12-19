import type { Root } from 'postcss'
import type { SourceFile } from 'yuku'
import type { ReferenceGraph, SizeBudget } from './analysis'
import type { AnalyzerFactory } from './analyzer'
import type { Targets } from './config'
import type { RuleMatch } from './custom-rule'
import type { Severity, Finding } from './diagnostics'
import type { RuleOptionSchema } from './rule-options'

/**
 * Rule IDs accepted in diagnostics and severity settings.
 */
export type RuleId = `${string}/${string}`

/**
 * Users can set the severity alone or also override rule options.
 */
export type RuleConfig<T = unknown> =
  | Severity
  | 'off'
  | readonly [Severity | 'off', T]

/**
 * Description used for preset filtering, rule queries, and documentation.
 */
export interface RuleMeta {
  /**
   * Short name within the plugin.
   */
  name: string
  /**
   * Feature detected by the rule.
   */
  description: string
  /**
   * Category used by presets.
   */
  category: string
  /**
   * Severity unless explicitly overridden.
   * @default 'warn'
   */
  defaultSeverity?: Severity
  /**
   * Built-in rule enabled by default.
   * @default true
   */
  recommended?: boolean
  /**
   * Templates accept variable names enclosed in double braces.
   */
  messages?: Record<string, string>
  /**
   * Suggested fix in diagnostics.
   */
  suggestion: string
  /**
   * Optional translation supplied by older plugins. Built-in rules use suggestion.
   */
  suggestionEn?: string
  /**
   * Dot-separated path in the browser compatibility database.
   */
  mdn?: string
}

/**
 * Artifact type selected by file extension.
 */
export type FileKind = 'script' | 'style' | 'json' | 'template' | 'asset'

/**
 * Read-only artifact information for rules. Binary assets have an empty code string.
 */
export interface RuleFile {
  /**
   * Relative path with forward slashes.
   */
  filename: string
  /**
   * Artifact type.
   */
  kind: FileKind
  /**
   * Text with the BOM removed.
   */
  code: string
  /**
   * Original file size in bytes.
   */
  size: number
  /**
   * Compute a digest of the original binary contents on demand for assets.
   */
  digest?: () => string
  /**
   * Owning subpackage, or an empty string for the main package.
   */
  package: string
  /**
   * Shared Yuku or PostCSS syntax tree. Absent for other file types and on parse failure.
   */
  ast?: SourceFile | Root | undefined
}

/**
 * TypeScript allows callbacks typed as void to return a Promise. The union preserves existing
 * void callbacks while rejecting async functions at assignment time.
 */
// oxlint-disable-next-line typescript/no-invalid-void-type
export type SyncHookResult = void | undefined

/**
 * A match passed from an analyzer to a rule. Offsets count UTF-16 code units after BOM removal.
 */
export type RuleReport = RuleMatch & {
  /**
   * Build-relative artifact to use instead of the project or package root.
   */
  file?: string
  /**
   * Additional artifact positions specified as zero-based UTF-16 offsets.
   */
  relatedLocations?: readonly {
    /**
     * Build-relative artifact path.
     */
    file: string
    /**
     * Offset after BOM removal, or zero for binary files.
     */
    offset: number
    /**
     * Reason for including the position.
     */
    message?: string
  }[]
  /**
   * More specific MDN compatibility path for a member of a feature family.
   */
  mdn?: string
  /**
   * Minimum host or component version, or false when no version provides the feature.
   */
  minimum?: string | false
  /**
   * Feature documentation URL.
   */
  url?: string
  /**
   * Script execution phase.
   */
  phase?: NonNullable<Finding['phase']>
  /**
   * Polyfill load status in the current scope and requirements for the targets.
   */
  polyfill?: NonNullable<Finding['polyfill']>
  /**
   * ID of a message template declared by the current rule.
   */
  messageId?: string
}

/**
 * Sum the original sizes of selected files in bytes so rules can check subpackages after the file scan.
 */
export interface RulePackage {
  /**
   * Subpackage root, or an empty string for the main package.
   */
  name: string
  /**
   * Total size in bytes of all selected files in this package.
   */
  size: number
  /**
   * Project size limit. Rules may override it through their own options.
   */
  maxPackageBytes: number | undefined
}

/**
 * All hooks must run synchronously. Hooks can still read the original text when script or stylesheet parsing fails.
 */
export type RuleHooks = {
  /**
   * Check a byte limit at the end of the scan and include it in size reports.
   */
  sizeBudget?: SizeBudget
  /**
   * Receive byte-identical copies in scan order, excluding the first copy.
   */
  duplicateAsset?: (file: RuleFile, original: string) => SyncHookResult
  /**
   * Request the static reference graph and inspect it before the end hook.
   */
  references?: (graph: ReferenceGraph) => SyncHookResult
  /**
   * Initialize each analyzer factory once and run its analyzer once per successfully parsed file.
   */
  analyzer?: AnalyzerFactory
  /**
   * Subscribe by event ID to matches from shared analyzers and platform hooks. Project-level events have no file.
   */
  matches?: Record<
    RuleId,
    (match: RuleReport, file?: RuleFile) => SyncHookResult
  >
  /**
   * Called once per scan.
   */
  start?: () => SyncHookResult
  /**
   * Check the original artifact text before parsing to preserve the execution order of legacy text rules.
   */
  beforeFile?: (file: RuleFile) => SyncHookResult
  /**
   * Called for every selected file.
   */
  file?: (file: RuleFile) => SyncHookResult
  /**
   * Called for each package before end. Reports default to the package root.
   */
  package?: (pkg: RulePackage) => SyncHookResult
  /**
   * Run project-level checks after visiting all files.
   */
  end?: () => SyncHookResult
} & {
  [K in FileKind]?: (file: RuleFile) => SyncHookResult
}

/**
 * Submit a match with optional template data during a synchronous rule hook.
 */
export type RuleReportHandler = (
  match: RuleReport & {
    /**
     * Values substituted into the selected message template.
     */
    data?: Record<string, string | number>
  },
) => void

/**
 * Context shared by a rule instance throughout a single analysis.
 */
export interface PluginRuleContext<T = unknown> {
  /**
   * Validated options with defaults applied.
   */
  options: T
  /**
   * Current platform ID.
   */
  platform: string
  /**
   * Minimum target versions.
   */
  targets: Readonly<Targets>
  /**
   * Report matches synchronously using UTF-16 offsets in the current file. Project hooks may specify a file or report at the root.
   */
  report: RuleReportHandler
}

/**
 * Metadata and option contracts shared by built-in rules and plugins.
 */
export interface PlatformRule<T = unknown> {
  /**
   * Metadata used in diagnostics and queries.
   */
  meta: RuleMeta
  /**
   * Option descriptions, constraints, and examples declared with defineRuleOptions.
   */
  optionSchema?: RuleOptionSchema
  /**
   * Initial option values. Rules with neither defaults nor a validator accept no options.
   */
  defaultOptions?: T
  /**
   * Validate merged options and throw an error or return false on failure.
   */
  validateOptions?: (options: unknown) => boolean
  /**
   * Filter matches by options and guard status in scans and individual rule tests.
   */
  shouldReport?(options: T, guarded: boolean): boolean
  /**
   * For adapters that register only metadata, omitting this hook subscribes to platform matches by rule ID.
   */
  create?(context: PluginRuleContext<T>): RuleHooks
}

/**
 * Official and plugin rules both use create to declare hooks for each scan.
 */
export interface RuleDefinition<T = unknown> extends PlatformRule<T> {
  /**
   * Receive validated options and the current rule's report function and return synchronous hooks.
   */
  create(context: PluginRuleContext<T>): RuleHooks
}
