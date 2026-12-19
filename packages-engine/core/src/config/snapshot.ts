import type {
  MpDoctorOptions,
  PlatformAdapter,
  PlatformRegistry,
  RuleConfig,
  RuleId,
  ResolvedConfig,
} from '@mp-doctor/types'
import { describeRules } from './metadata'
import { resolveOptions } from './resolve'

/**
 * Query rules, presets, and options before building. Supply additional platforms, plugins, and custom rules separately when reusing the config.
 * @param platforms - Default adapter or list of platforms supplied by the entry point.
 * @param options - User configuration.
 * @returns Merged config, executable rules, rule metadata, and presets.
 * @example
 * ```typescript
 * import { resolveConfig } from '@mp-doctor/core'
 * import { wechat } from '@mp-doctor/platform-wechat'
 * const { config } = resolveConfig(wechat)
 * ```
 */
export function resolveConfig(
  platforms: PlatformAdapter | PlatformRegistry,
  options: MpDoctorOptions = {},
): ResolvedConfig {
  const {
    adapter,
    definitions,
    settings,
    presets,
    root,
    outDir,
    platform,
    targets,
    reportDir,
    reports,
    failOn,
    baseline,
  } = resolveOptions(options, platforms)
  const rules: Record<RuleId, RuleConfig> = {}
  const autoDowngrade: RuleId[] = []

  for (const [id, setting] of settings) {
    rules[id] =
      setting.options === undefined
        ? setting.level
        : [setting.level, setting.options]

    if (setting.autoDowngrade) {
      autoDowngrade.push(id)
    }
  }

  return {
    adapter,
    config: {
      root,
      outDir,
      platform,
      targets,
      reportDir,
      reports,
      failOn,
      // Skip the default preset when reusing this config because the rules are already expanded.
      extends: [],
      rules,
      autoDowngrade,
      ...(baseline === undefined ? {} : { baseline }),
      ...filePolicies(options),
      ...(options.reportOptions === undefined
        ? {}
        : { reportOptions: options.reportOptions }),
      ...(options.maxPackageBytes === undefined
        ? {}
        : { maxPackageBytes: options.maxPackageBytes }),
      ...(options.updateBaseline === undefined
        ? {}
        : { updateBaseline: options.updateBaseline }),
    },
    rules: Object.fromEntries(definitions),
    ruleMetadata: describeRules(definitions, presets),
    presets: Object.fromEntries(presets),
  }
}

/**
 * Preserve file selectors when reloading printed configuration.
 * @param options - Original project settings.
 * @returns Configured selectors without implicit defaults.
 */
function filePolicies(options: MpDoctorOptions) {
  return {
    ...(options.overrides && { overrides: options.overrides }),
    ...(options.ignores && { ignores: options.ignores }),
    ...(options.exclude === undefined ? {} : { exclude: options.exclude }),
  }
}
