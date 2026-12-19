import type { CustomRule } from './custom-rule'
import type { Severity } from './diagnostics'
import type { PlatformAdapter } from './platform'
import type { Preset, RulePlugin } from './plugin'
import type { ReportFormat, ReportOptions } from './report'
import type { RuleId, RuleConfig, RuleDefinition } from './rule'
import type { RuleMetadata } from './rule-options'

/**
 * Minimum target versions. Browser versions approximate engine capabilities.
 */
export interface Targets {
  /**
   * iOS Safari version.
   */
  ios?: string
  /**
   * Chrome version.
   */
  chrome?: string
  /**
   * WeChat base library version.
   */
  wechatBaseLibrary?: string
  /**
   * Douyin base library version.
   */
  douyinBaseLibrary?: string
  /**
   * Alipay base library version.
   */
  alipayBaseLibrary?: string
  /**
   * QQ base library version.
   */
  qqBaseLibrary?: string
  /**
   * Baidu Smart Program base library version.
   */
  baiduBaseLibrary?: string
  /**
   * Xiaohongshu Mini Program base library version.
   */
  xhsBaseLibrary?: string
  /**
   * Adapters for other platforms can declare their own base library version fields.
   */
  [name: `${string}BaseLibrary`]: string | undefined
}

/**
 * Severity changes for generated artifacts matching any listed glob.
 */
export interface FileOverride<Id extends RuleId = RuleId> {
  /**
   * POSIX glob patterns relative to the build directory.
   */
  files: string[]
  /**
   * Explicit levels retain global rule parameters and bypass automatic downgrades.
   */
  rules: Partial<Record<Id, Severity | 'off'>>
}

/**
 * Suppress matching diagnostics before baseline comparison.
 */
export interface FileIgnore<Id extends RuleId = RuleId> {
  /**
   * POSIX glob patterns relative to the build directory.
   */
  files: string[]
  /**
   * Registered rule IDs eligible for suppression.
   */
  rules: Id[]
  /**
   * Explanation included in audit reports.
   */
  reason?: string
  /**
   * Last valid UTC date in YYYY-MM-DD format.
   */
  expires?: string
}

/**
 * Options shared by the CLI, build plugins, and analysis API.
 */
export interface MpDoctorOptions {
  /**
   * Project root. Defaults to the build tool's root or the current working directory.
   */
  root?: string
  /**
   * Build directory. Overrides the directory inferred by the build tool. If neither is set, use the platform's defaultOutDir.
   */
  outDir?: string
  /**
   * Target Mini Program platform. Defaults to the first platform registered by the entry point, which is WeChat in the main package.
   *
   * @default 'mp-weixin'
   */
  platform?: string
  /**
   * Additional platforms registered only for this config. Select an adapter by name via platform.
   * @default []
   */
  platforms?: readonly PlatformAdapter[]
  /**
   * Minimum versions to compare. Explicit versions take precedence over Browserslist results.
   */
  targets?: Targets
  /**
   * Derive minimum iOS Safari and Chrome versions from Browserslist queries. Explicit targets take precedence.
   */
  browserslist?: string | string[]
  /**
   * Synchronous rules run on each selected text artifact.
   */
  customRules?: CustomRule[]
  /**
   * Presets applied in order. An empty array disables the default selection.
   * @default ['recommended']
   */
  extends?: (string | Preset)[]
  /**
   * Plugins that use their configuration keys as rule namespaces.
   */
  plugins?: Record<string, RulePlugin>
  /**
   * Configure static reference collection and filter diagnostics in the output.
   */
  reportOptions?: ReportOptions
  /**
   * Override severity per rule. Set a rule to off to exclude it.
   */
  rules?: Record<RuleId, RuleConfig>
  /**
   * Downgrade guarded or supported matches to info for all or selected rules in the current rules object.
   * @default false
   */
  autoDowngrade?: Preset['autoDowngrade']
  /**
   * Exclusion patterns relative to the build directory.
   */
  exclude?: string[]
  /**
   * Apply file-specific rule levels in declaration order.
   */
  overrides?: FileOverride[]
  /**
   * Suppress each finding with the first matching unexpired entry.
   */
  ignores?: FileIgnore[]
  /**
   * Size limit in bytes for the main package or each subpackage. If omitted, only measure sizes.
   */
  maxPackageBytes?: number
  /**
   * Report formats to generate.
   *
   * @default ['console']
   */
  reports?: ReportFormat[]
  /**
   * Directory for report files, relative to the project root. Use {platform} for the adapter name.
   *
   * @default 'reports/mp-doctor'
   */
  reportDir?: string
  /**
   * Minimum severity at which a new issue triggers failure.
   *
   * @default 'error'
   */
  failOn?: 'error' | 'warn' | 'never'
  /**
   * Baseline JSON file relative to the project root. Use {platform} for the adapter name.
   */
  baseline?: string
  /**
   * Save current risks as the baseline. The default path is mp-doctor.baseline.json.
   *
   * @default false
   */
  updateBaseline?: boolean
}

/**
 * Expanded settings for display or reuse with the original platform, plugin and custom rule registrations.
 * Paths are absolute and target versions already include Browserslist results.
 */
export interface ConfigSnapshot extends Pick<
  MpDoctorOptions,
  | 'baseline'
  | 'exclude'
  | 'overrides'
  | 'ignores'
  | 'reportOptions'
  | 'maxPackageBytes'
  | 'updateBaseline'
> {
  /**
   * Absolute project root.
   */
  root: string
  /**
   * Absolute artifact directory.
   */
  outDir: string
  /**
   * Name of the selected adapter.
   */
  platform: string
  /**
   * Effective minimum versions.
   */
  targets: Targets
  /**
   * Absolute report directory.
   */
  reportDir: string
  /**
   * Selected report formats.
   */
  reports: ReportFormat[]
  /**
   * Failure threshold after applying defaults.
   */
  failOn: NonNullable<MpDoctorOptions['failOn']>
  /**
   * Empty because the rule table includes all preset settings.
   */
  extends: (string | Preset)[]
  /**
   * Expanded severities and validated options by rule ID.
   */
  rules: Record<RuleId, RuleConfig>
  /**
   * Rules eligible for automatic downgrades.
   */
  autoDowngrade: RuleId[]
}

/**
 * Configuration query result available before the build directory exists.
 */
export interface ResolvedConfig {
  /**
   * Selected platform implementation.
   */
  adapter: PlatformAdapter
  /**
   * Expanded settings without extension registrations.
   */
  config: ConfigSnapshot
  /**
   * Executable definitions including disabled rules.
   */
  rules: Record<string, RuleDefinition>
  /**
   * Descriptions and examples for configuration tools.
   */
  ruleMetadata: Record<string, RuleMetadata>
  /**
   * Available presets by registered name.
   */
  presets: Record<string, Preset>
}
