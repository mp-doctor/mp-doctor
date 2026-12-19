import {
  analyze as inspect,
  analyzeBatch as inspectBatch,
  resolveConfig as resolve,
} from '@mp-doctor/core'
import { platforms } from '@mp-doctor/platforms'
import { writeReport } from '@mp-doctor/reporter'
import type {
  MpDoctorOptions,
  ResolvedConfig,
  RulePlugin,
  PlatformAdapter,
} from '@mp-doctor/types'
import type { DefinedConfig } from './config'

/**
 * Preserve editor suggestions for rule names and option types in config files.
 * @template P - Namespaces and rules inferred from the plugin registry, or never when omitted.
 * @template A - Additional platforms registered by the project.
 * @template Name - Enabled platform name. Defaults to WeChat.
 * @param options - Project configuration.
 * @returns The original config.
 * @example
 * ```typescript
 * import { defineConfig } from 'mp-doctor'
 *
 * export default defineConfig({
 *   targets: { ios: '15.0' },
 *   customRules: [{
 *     id: 'custom/debug',
 *     feature: 'Debug marker',
 *     suggestion: 'Remove the debug marker.',
 *     check({ code }) {
 *       const offset = code.indexOf('__DEBUG__')
 *       return offset < 0 ? [] : [{ offset }]
 *     },
 *   }],
 * })
 * ```
 */
export function defineConfig<
  const P extends Record<string, RulePlugin> = never,
  const A extends readonly PlatformAdapter[] = [],
  const Name extends string = 'mp-weixin',
>(options: DefinedConfig<P, A, Name>): NoInfer<DefinedConfig<P, A, Name>> {
  return options
}

/**
 * Synchronously analyze Mini Program build artifacts for the selected platform.
 * @param options - Project paths and diagnostic settings.
 * @returns Complete report including the baseline comparison.
 * @example
 * ```typescript
 * import { analyze } from 'mp-doctor'
 * const report = analyze({ outDir: 'build' })
 * ```
 */
export function analyze(options: MpDoctorOptions = {}) {
  return inspect(platforms, options)
}

/**
 * Synchronously analyze build artifacts and output reports as configured.
 * @param options - Scan and report options.
 * @param print - Custom terminal output function.
 * @returns Complete report before display filters are applied.
 * @example
 * ```typescript
 * import { run } from 'mp-doctor'
 * run({ reports: ['console','html'] })
 * ```
 */
export function run(
  options: MpDoctorOptions = {},
  print?: (message: string) => void,
) {
  return inspect(platforms, options, (report, resolved) =>
    writeReport(report, resolved, print),
  )
}

/**
 * Resolve project options using the platforms registered by the main package without reading build artifacts.
 * @param options - Project configuration and additional platforms.
 * @returns Selected adapter, configuration snapshot, rule definitions, metadata and presets.
 * @example
 * ```typescript
 * import { resolveConfig } from 'mp-doctor'
 * const demo = { name: 'demo', defaultOutDir: 'build' }
 * const { config } = resolveConfig({ platforms: [demo], platform: 'demo' })
 * console.log(config.platform) // 'demo'
 * // Restore additional registrations when scanning with this snapshot.
 * const scanOptions = { ...config, platforms: [demo] }
 * ```
 */
export function resolveConfig(options: MpDoctorOptions = {}): ResolvedConfig {
  return resolve(platforms, options)
}

/**
 * Analyze independent platform builds in order without printing or writing reports.
 * @param scans - One configuration per platform. Baseline updates are applied in order.
 * @returns Complete reports and whether any scan reached its failure threshold.
 * @example
 * ```typescript
 * import { analyzeBatch } from 'mp-doctor'
 * const batch = analyzeBatch([{ platform: 'mp-weixin' }, { platform: 'mp-alipay' }])
 * console.log(batch.reports.map(report => report.platform))
 * ```
 */
export function analyzeBatch(scans: readonly MpDoctorOptions[]) {
  return inspectBatch(platforms, scans)
}

/**
 * Scan and emit reports for each platform, defaulting to a separate directory per platform.
 * @param scans - One configuration per platform.
 * @param print - Optional receiver for each console report.
 * @returns Ordered reports and the combined failure status.
 * @example
 * ```typescript
 * import { runBatch } from 'mp-doctor'
 * const batch = runBatch([{ platform: 'mp-weixin', reports: ['json'] }, { platform: 'mp-toutiao', reports: ['json'] }])
 * console.log(batch.failed)
 * ```
 */
export function runBatch(
  scans: readonly MpDoctorOptions[],
  print?: (message: string) => void,
) {
  return inspectBatch(platforms, scans, (report, resolved) =>
    writeReport(report, resolved, print),
  )
}
