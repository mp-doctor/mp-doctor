import type { CallExpression, SourceFile } from 'yuku'
import type { Reference } from './analysis'
import type {
  AnalyzerFactory,
  MatchEmitter,
  DependencyHandler,
} from './analyzer'
import type { Targets } from './config'
import type { Preset } from './plugin'
import type {
  RuleId,
  FileKind,
  RuleFile,
  SyncHookResult,
  PlatformRule,
} from './rule'

/**
 * How to identify host APIs statically.
 */
export interface HostApi {
  /**
   * Global object name.
   */
  global: string
  /**
   * Minimum base library versions for unqualified globals. Shared JavaScript rules
   * handle known identifiers. Other direct calls use the host rule. Use false for globals
   * unavailable in the logic layer and omit entries with unknown support.
   */
  globalVersions?: Record<string, string | false>
  /**
   * Device observations indexed by exact base library version and JavaScript rule ID.
   * Documented requirements take precedence over these observations.
   */
  globalSamples?: Record<string, Record<string, 'supported' | 'unsupported'>>
  /**
   * Static method for checking capabilities.
   */
  probe?: string
  /**
   * Map from method names to minimum versions.
   */
  versions: Record<string, string>
  /**
   * Minimum versions indexed by instance method, then by the host method returning the receiver.
   */
  instanceVersions?: ReadonlyMap<string, ReadonlyMap<string, string>>
  /**
   * Rule that records host method calls.
   */
  rule: RuleId
}

/**
 * Files and configuration for one platform analysis.
 */
export interface PlatformContext {
  /**
   * Include the reference list in the report even without graph subscribers.
   */
  includeReferences?: boolean
  /**
   * Shared script and style traversal to add when reference collection is enabled.
   */
  referenceAnalyzer?: AnalyzerFactory
  /**
   * Register a resolved dependency that does not use ordinary import resolution.
   */
  recordReference?: (reference: Reference) => void
  /**
   * Flag a source file containing a load with no statically known target.
   */
  recordDynamicLoad?: (file: string) => void
  /**
   * Event IDs subscribed to by enabled rules. Omit this field in manually created contexts to handle all events.
   */
  events?: ReadonlySet<string>
  /**
   * Check whether another rule handles a diagnostic on this artifact before ignores.
   * @param id - Registered rule ID.
   * @param file - Build-relative artifact path.
   * @returns Whether the rule is enabled after applying file overrides.
   */
  isRuleEnabled?: (id: RuleId, file: string) => boolean
  /**
   * Parse dependency scripts in advance and defer syntax errors until the file is scanned.
   */
  parseScript?: (filename: string) => SourceFile | undefined
  /**
   * Record a provisional script match in scan order if the dependency will be
   * analyzed in this pass. Return false to request immediate export resolution.
   * The report callback runs synchronously. Only the index check is retained.
   * @param source - Event ID with direct reporting subscribers.
   * @param dependency - Resolved build-relative script path.
   * @param test - Keep the match if this check passes after all file visits.
   * @param report - Emit the candidate immediately with the current file context.
   * @returns Whether the scanner accepted the conditional report.
   */
  deferScript?: (
    source: RuleId,
    dependency: string,
    test: () => boolean,
    report: () => void,
  ) => boolean
  /**
   * Track a resolution candidate for the current file, including missing paths that could take precedence on rebuild.
   * @param path - Candidate path relative to the build directory.
   */
  dependOn?: (path: string) => void
  /**
   * Skip caching this file's findings when future inputs cannot be enumerated.
   */
  skipFileCache?: () => void
  /**
   * File index including excluded files for reference resolution.
   */
  files: Set<string>
  /**
   * Attribute nested synchronous parser and link work to the current scan.
   */
  measure?: <T>(phase: 'parse' | 'dependencies', run: () => T) => T
  /**
   * Read indexed text by relative path.
   */
  read: (file: string) => string
  /**
   * Effective target versions.
   */
  targets: Targets
  /**
   * User-specified package size limit in bytes.
   */
  maxPackageBytes: number | undefined
  /**
   * Get the merged options for a rule.
   */
  options: (id: RuleId) => unknown
}

/**
 * Subpackage index and platform checks scoped to one scan.
 */
export interface PlatformHooks {
  /**
   * Whether the source package can load a file in the destination package.
   * Both arguments are package roots, with an empty string for the main package.
   */
  canReferencePackage?: (from: string, to: string) => boolean
  /**
   * Artifact types required by inspect. If omitted, inspect every successfully parsed file.
   */
  inspectKinds?: readonly FileKind[]
  /**
   * Return the root of the subpackage that owns the file.
   */
  owner?: (file: string) => string
  /**
   * Return the path of a static dependency in the build output.
   */
  resolve?: (file: string, specifier: string) => string | undefined
  /**
   * Check that a reference exists and respects subpackage constraints.
   */
  check?: (
    file: string,
    emit: MatchEmitter,
    specifier: string,
    offset: number,
  ) => void
  /**
   * Check configuration, templates, or other platform files.
   */
  inspect?: (
    file: RuleFile,
    emit: MatchEmitter,
    link: DependencyHandler,
  ) => void
  /**
   * Inspect a versioned instance method after resolving its factory.
   * @param method - Canonical factory().method key.
   * @param offset - Method or alias position at the call site.
   * @param emit - Report findings for the current file.
   */
  instanceCall?: (
    method: string,
    offset: number,
    emit: MatchEmitter,
  ) => SyncHookResult
  /**
   * Inspect direct and aliased calls on the unshadowed host global,
   * including methods without an entry in the API version table.
   * @param file - Build-relative script path.
   * @param method - Statically known method name.
   * @param call - Original call expression, shared with other visitors.
   * @param emit - Report findings in the current execution phase.
   */
  hostCall?: (
    file: string,
    method: string,
    call: CallExpression,
    emit: MatchEmitter,
  ) => SyncHookResult
  /**
   * Reuse the results of shared selector parsing.
   */
  selector?: (
    file: string,
    type: string,
    offset: number,
    emit: MatchEmitter,
  ) => void
  /**
   * Receive byte totals by package after scanning all files.
   */
  end?: (
    sizes: ReadonlyMap<string, number>,
    collect: (pkg: string) => MatchEmitter,
  ) => void
}

/**
 * Each platform declares its file types, rules, and project analysis strategy.
 */
export interface PlatformAdapter {
  /**
   * Opt side-effect-free file checks into incremental scans. Return their implicit inputs
   * or undefined to run the file hooks on every scan. Register dynamic inputs with dependOn.
   * @param filename - Build-relative path of the artifact.
   * @param kind - File type determined by the platform extensions.
   * @returns Build-relative dependencies, or undefined to disable reuse for this file.
   */
  cacheDependencies?: (
    filename: string,
    kind: FileKind,
  ) => readonly string[] | undefined
  /**
   * Platform ID for the CLI and reports. Must be unique within the registry.
   */
  name: string
  /**
   * Default build output path relative to the project root.
   */
  defaultOutDir: string
  /**
   * Lowercase extensions beyond standard JS, CSS, and JSON, including the leading dot.
   */
  extensions?: Partial<
    Record<'scripts' | 'styles' | 'templates', readonly string[]>
  >
  /**
   * Version field for the platform's base library.
   */
  target?: keyof Targets
  /**
   * Host object and API version table.
   */
  host?: HostApi
  /**
   * Rule definitions keyed by fully qualified ID.
   */
  rules?: Record<string, PlatformRule>
  /**
   * Named presets provided by the platform.
   */
  presets?: Record<string, Preset>
  /**
   * Initialize the index and checks for this scan.
   */
  setup?: (context: PlatformContext) => PlatformHooks
}

/**
 * Platforms supplied by the entry point, with the default first. Projects can register others via platforms.
 */
export type PlatformRegistry = readonly [PlatformAdapter, ...PlatformAdapter[]]
