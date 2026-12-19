import type { Reference, SizeAnalysis } from './analysis'
import type { Targets, MpDoctorOptions } from './config'
import type { Severity, Finding } from './diagnostics'
import type { RuleId } from './rule'
import type { BuildMetadata } from './trend'

/**
 * Report output format.
 */
export type ReportFormat = 'console' | 'json' | 'html' | 'sarif' | 'prompt'

/**
 * @deprecated Use ReportFormat for output format names.
 */
export type Reporter = ReportFormat

/**
 * First reason a visited artifact could not reuse its previous diagnostics.
 */
export type CacheMissReason =
  | 'cold'
  | 'configuration'
  | 'newFile'
  | 'content'
  | 'sourceMap'
  | 'dependency'
  | 'adapter'
  | 'extension'
  | 'projectRule'
  | 'uncacheable'

/**
 * Exclusive milliseconds spent in instrumented scan phases.
 */
export interface ScanTimings {
  /**
   * Discover and select build paths.
   */
  traversal: number
  /**
   * Read artifact text or binary data.
   */
  read: number
  /**
   * Parse files and source maps.
   */
  parse: number
  /**
   * Execute rule hooks and shared analyzers.
   */
  rules: number
  /**
   * Resolve links and aggregate the dependency graph.
   */
  dependencies: number
  /**
   * Render and write reports in the bundler integration. Zero before output.
   */
  report: number
}

/**
 * File visits and elapsed time for one incremental scan.
 */
export interface ScanStats {
  /**
   * Milliseconds from option resolution through baseline processing, before report output.
   */
  durationMs: number
  /**
   * File visits replaced by cached diagnostics.
   */
  cacheHits: number
  /**
   * Restored visits divided by restored plus analyzed visits, or zero without visits.
   */
  cacheHitRate: number
  /**
   * Counts by first cache miss reason, excluding size-only files.
   */
  cacheMisses: Partial<Record<CacheMissReason, number>>
  /**
   * Phase measurements exclude configuration, cache bookkeeping and baseline work.
   */
  timings: ScanTimings
  /**
   * Files visited by rule hooks, including the initial scan.
   */
  analyzedFiles: number
  /**
   * Files counted for size only, with no applicable file hooks.
   */
  skippedFiles: number
}

/**
 * Audit one rule within one ignore entry, including entries with no matches.
 */
export interface IgnoreResult {
  /**
   * Configured artifact globs.
   */
  files: string[]
  /**
   * Registered rule being suppressed.
   */
  rule: RuleId
  /**
   * Explanation supplied in the config.
   */
  reason?: string
  /**
   * Inclusive UTC expiration date.
   */
  expires?: string
  /**
   * Number of diagnostics removed before baseline comparison.
   */
  count: number
  /**
   * Expired entries take precedence over unused status.
   */
  status: 'applied' | 'unused' | 'expired'
}

/**
 * Complete diagnostic results.
 */
export interface Report {
  /**
   * Identifiers recorded by the build pipeline for historical reports.
   */
  build?: BuildMetadata
  /**
   * JSON scan format. Reports saved before version 1 omit this field.
   */
  schemaVersion?: 1
  /**
   * Number of files scanned.
   */
  files: number
  /**
   * Target platform.
   */
  platform: string
  /**
   * Versions used for comparison.
   */
  targets: Targets
  /**
   * Total file size in bytes by package root.
   */
  packages: Record<string, number>
  /**
   * Build directory size breakdown. Older saved reports may omit it.
   */
  sizeAnalysis?: SizeAnalysis
  /**
   * Resolved dependencies ordered by source path and offset when reportOptions.includeReferences is enabled.
   */
  references?: Reference[]
  /**
   * Individual matches, including supported features.
   */
  findings: Finding[]
  /**
   * Ignore counts by entry and rule, omitted when no ignores are configured.
   */
  ignores?: IgnoreResult[]
  /**
   * Counts by severity and baseline status.
   */
  summary: Record<Severity | 'new' | 'existing' | 'resolved', number>
  /**
   * Whether the failure threshold was reached.
   */
  failed: boolean
}

/**
 * Configure dependency collection and display filters. Baseline comparisons and failure checks always use the full results.
 */
export interface ReportOptions {
  /**
   * Collect resolved static dependencies even if no enabled rule needs the graph.
   * @default false
   */
  includeReferences?: boolean
  /**
   * Include the byte count of every selected artifact in sizeAnalysis.
   * @default false
   */
  includeFileSizes?: boolean
  /**
   * Include nearby lines from embedded sources in findings. Enabled for HTML reports by default.
   */
  includeSourceContext?: boolean
  /**
   * Display only application or dependency findings. Omit to show both.
   */
  origin?: 'application' | 'dependency'
  /**
   * Whether to show features supported by the targets.
   * @default true
   */
  includeSupported?: boolean
  /**
   * Whether to show guarded features.
   * @default true
   */
  includeGuarded?: boolean
  /**
   * Whether to show existing risks.
   * @default true
   */
  includeExisting?: boolean
  /**
   * Minimum severity to display.
   * @default 'info'
   */
  minSeverity?: Severity
  /**
   * Context for fixes written to prompt.md.
   */
  prompt?: {
    /**
     * Include build artifact snippets.
     * @default false
     */
    includeSnippet?: boolean
    /**
     * Include suggestions from rules.
     * @default true
     */
    includeSuggestion?: boolean
    /**
     * Keep existing risks that pass the display filters.
     * @default false
     */
    includeExisting?: boolean
    /**
     * Maximum number of diagnostics to write.
     * @default 50
     */
    maxFindings?: number
  }
}

/**
 * Absolute paths and output settings passed to the reporter.
 */
export type OutputOptions = Pick<MpDoctorOptions, 'reportOptions'> & {
  /**
   * Absolute project root.
   */
  root: string
  /**
   * Absolute path to the scanned build artifacts.
   */
  outDir: string
  /**
   * Absolute directory for report files.
   */
  reportDir: string
  /**
   * Selected report formats.
   */
  reports: ReportFormat[]
  /**
   * Absolute baseline path when comparison or update is enabled.
   */
  baseline: string | undefined
}

/**
 * Results of independent platform scans in request order.
 */
export interface BatchReport {
  /**
   * Complete reports before output filters.
   */
  reports: Report[]
  /**
   * Whether any platform reached its own failure threshold.
   */
  failed: boolean
}

/**
 * A measurement before and after a build change.
 */
export interface MeasurementChange {
  /**
   * Earlier value, or zero for a new package.
   */
  previous: number
  /**
   * Later value, or zero for a removed package.
   */
  current: number
  /**
   * Current minus previous, in the original unit.
   */
  delta: number
}

/**
 * A file or npm dependency added, removed or resized between two complete inventories.
 */
export interface SizeChange extends MeasurementChange {
  /**
   * Build-relative file path or npm name.
   */
  name: string
  /**
   * Inventory membership distinguishes a zero-byte addition from an unchanged file.
   */
  status: 'added' | 'removed' | 'changed'
}

/**
 * Risk occurrences and build measurements compared independently of saved baselines.
 */
export interface ReportComparison {
  /**
   * Severity totals before matching occurrences, including changes of severity.
   */
  riskCounts?: Record<'error' | 'warn', MeasurementChange>
  /**
   * Redundant bytes when duplicate detection ran on both builds.
   */
  duplicateBytes?: MeasurementChange
  /**
   * Current optimization candidates with independent estimates by scope.
   */
  recommendations?: SizeAnalysis['recommendations']
  /**
   * Optional CI limits evaluated by the comparison command.
   */
  checks?: {
    /**
     * Human-readable measurement name with units where applicable.
     */
    metric: string
    /**
     * New occurrence count or signed byte change.
     */
    actual: number
    /**
     * Inclusive count or byte allowance after resolving percentages.
     */
    limit: number
    /**
     * Whether the measurement stayed within its allowance.
     */
    passed: boolean
  }[]
  /**
   * Platform shared by both scans.
   */
  platform: string
  /**
   * Target versions used for each scan.
   */
  targets: { previous: Targets; current: Targets }
  /**
   * Number of selected files.
   */
  files: MeasurementChange
  /**
   * Combined size of the selected packages in bytes.
   */
  totalBytes: MeasurementChange
  /**
   * Bytes by package root, including added and removed packages.
   */
  packages: Record<string, MeasurementChange>
  /**
   * Changed paths by absolute byte difference when both scans include file sizes.
   */
  fileSizeChanges?: SizeChange[]
  /**
   * Positive net growth by npm name or application path when both inventories are complete.
   */
  growthDrivers?: {
    /**
     * npm name or individual application file.
     */
    name: string
    /**
     * Aggregation level of this row.
     */
    kind: 'dependency' | 'file'
    /**
     * Net increase after reductions, in bytes.
     */
    delta: number
    /**
     * Bytes from newly emitted paths.
     */
    addedBytes: number
    /**
     * Extra bytes in existing files that grew.
     */
    expandedBytes: number
    /**
     * Bytes offset by removed or smaller files.
     */
    reducedBytes: number
    /**
     * File contributing the largest positive change.
     */
    largestIncrease: SizeChange
  }[]
  /**
   * Changed npm totals by absolute byte difference when both scans include dependency sizes.
   */
  dependencySizeChanges?: SizeChange[]
  /**
   * Unmatched warnings and errors from the current report.
   */
  added: Finding[]
  /**
   * Unmatched warnings and errors from the previous report.
   */
  resolved: Finding[]
  /**
   * Matched risks whose severity changed between warning and error.
   */
  changed: { previous: Finding; current: Finding }[]
  /**
   * Number of matching risk occurrences with the same severity.
   */
  unchanged: number
}

/**
 * Only the saved findings and build measurements participate in a comparison.
 */
export type ReportSnapshot = Pick<
  Report,
  | 'build'
  | 'schemaVersion'
  | 'platform'
  | 'targets'
  | 'files'
  | 'packages'
  | 'findings'
> & {
  /**
   * Optional complete inventories from saved reports or the previous build.
   */
  sizeAnalysis?: Pick<SizeAnalysis, 'duplicateBytes' | 'recommendations'> & {
    /**
     * File bytes by build-relative path.
     */
    fileSizes?: { file: string; bytes: number }[]
    /**
     * npm bytes grouped by dependency name.
     */
    dependencies?: { name: string; bytes: number }[]
  }
}
