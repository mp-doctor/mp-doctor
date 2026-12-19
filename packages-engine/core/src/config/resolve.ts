import { resolve } from 'node:path'
import type {
  MpDoctorOptions,
  ReportFormat,
  PlatformAdapter,
  PlatformRegistry,
} from '@mp-doctor/types'
import * as v from 'valibot'
import { resolvePlatform } from './platform'
import { resolveRules } from './registry'
import { schema } from './schema'
import { resolveTargets, validateTargets } from './targets'

/**
 * Resolve paths relative to the project root.
 * @param options - User options.
 * @param platforms - Platform or list of platforms supplied by the entry point.
 * @param defaultReportDir - Relative report directory when the caller omits one.
 * @returns Options ready for file collection and reporting.
 */
export function resolveOptions(
  options: MpDoctorOptions,
  platforms: PlatformAdapter | PlatformRegistry,
  defaultReportDir = 'reports/mp-doctor',
) {
  v.parse(schema, options)
  const adapter = resolvePlatform(platforms, options)

  validateTargets(options, adapter)
  const registry = resolveRules(options, adapter)
  const root = resolve(options.root ?? '.')
  const outDir = resolve(root, options.outDir ?? adapter.defaultOutDir)
  const reportDir = resolve(
    root,
    (options.reportDir ?? defaultReportDir).replaceAll(
      '{platform}',
      adapter.name,
    ),
  )
  const reports: ReportFormat[] = options.reports ?? ['console']
  const baseline = resolveBaselinePath(root, options, adapter.name)
  const targets = resolveTargets(options, root)

  return {
    ...options,
    root,
    outDir,
    reportDir,
    reports,
    includeSourceContext:
      options.reportOptions?.includeSourceContext ?? reports.includes('html'),
    baseline,
    targets,
    ...registry,
    adapter,
    platform: adapter.name,
    failOn: options.failOn ?? 'error',
  }
}

/**
 * Resolved absolute paths and diagnostic settings.
 */
export type ResolvedOptions = ReturnType<typeof resolveOptions>

/**
 * Allow an omitted filename only when updating the baseline.
 * @param root - Project root directory.
 * @param options - Baseline options.
 * @param platform - Validated adapter name for platform-specific paths.
 * @returns Absolute path to the baseline file, or undefined if disabled.
 */
function resolveBaselinePath(
  root: string,
  options: MpDoctorOptions,
  platform: string,
) {
  if (options.baseline === undefined && options.updateBaseline !== true) {
    return undefined
  }

  return resolve(
    root,
    options.baseline?.replaceAll('{platform}', platform) ??
      'mp-doctor.baseline.json',
  )
}
