import type {
  MpDoctorOptions,
  OutputOptions,
  PlatformAdapter,
  PlatformRegistry,
  Report,
  ScanStats,
} from '@mp-doctor/types'
import { validatePaths } from './config/paths'
import { resolveOptions } from './config/resolve'
import { scanArtifacts } from './scan/artifacts'
import { createIncrementalCache } from './scan/incremental'
import { createProfile } from './scan/profile'

/**
 * Bind the platform to the analyzer and optionally pass the report to an output handler.
 * @param platforms - Default adapter or list of platforms supplied by the entry point.
 * @param options - Build directory and diagnostic settings for the scan.
 * @param output - Optional report handler.
 * @returns Complete diagnostic results.
 * @example
 * ```typescript
 * import { analyze } from '@mp-doctor/core'
 * import { wechat } from '@mp-doctor/platform-wechat'
 * const report = analyze(wechat, { outDir: 'build' })
 * ```
 */
export function analyze(
  platforms: PlatformAdapter | PlatformRegistry,
  options: MpDoctorOptions = {},
  output?: (report: Report, options: OutputOptions) => void,
) {
  const resolved = resolveOptions(options, platforms)

  validatePaths(resolved)
  const report = scanArtifacts(resolved)

  output?.(report, resolved)

  return report
}

/**
 * Reuse file diagnostics across successive builds on platforms that declare their inputs.
 * @param platforms - Default platform or registry shared by the builds.
 * @param output - Receives the report and output settings with per-build statistics.
 * @returns A synchronous analyzer with a private cache and an optional per-call output override.
 * @example
 * ```typescript
 * import { createIncrementalAnalyzer } from '@mp-doctor/core'
 * import { wechat } from '@mp-doctor/platform-wechat'
 * const scan = createIncrementalAnalyzer(wechat, (_, { stats }) => console.log(stats.cacheHits))
 * scan({ outDir: 'build' })
 * const next = scan({ outDir: 'build' }) // Reuses unchanged file diagnostics.
 * ```
 */
export function createIncrementalAnalyzer(
  platforms: PlatformAdapter | PlatformRegistry,
  output?: (
    report: Report,
    options: OutputOptions & { stats: ScanStats },
  ) => void,
) {
  const cache = createIncrementalCache()

  return (options: MpDoctorOptions = {}, emit = output) => {
    const profile = createProfile()
    const resolved = resolveOptions(options, platforms)

    validatePaths(resolved)
    const report = scanArtifacts(resolved, cache, profile)

    emit?.(report, { ...resolved, stats: profile.finish() })

    return report
  }
}
