import { join } from 'node:path'
import process from 'node:process'
import { analyze, analyzeBatch, resolvePlatform } from '@mp-doctor/core'
import type {
  Report,
  OutputOptions,
  MpDoctorOptions,
  PlatformRegistry,
} from '@mp-doctor/types'
import type { cac } from 'cac'
import * as v from 'valibot'
import { buildMetadata } from '../../../../internal/build-metadata'
import { textOption } from '../arguments'
import { readOptions } from '../config'
import { logger } from '../logger'

/**
 * Keep target versions without CLI overrides and set exit code 1 when findings reach the failure threshold.
 * @param platforms - Platforms supplied by the entry point.
 * @param outDir - Positional argument specifying the build directory.
 * @param raw - Options parsed by cac.
 */
async function check(
  platforms: PlatformRegistry,
  outDir: string | undefined,
  raw: unknown,
) {
  const merged = await readOptions(raw, outDir)

  if (analyze(platforms, merged, await reportWriter(raw)).failed) {
    process.exitCode = 1
  }
}

/**
 * Split shared browser settings and platform-specific versions across the selected builds.
 * @param platforms - Entry point adapters.
 * @param names - Requested platform IDs in scan order.
 * @param options - Shared config with explicit command-line overrides.
 * @returns One independent config per platform.
 */
function batchOptions(
  platforms: PlatformRegistry,
  names: string[],
  options: MpDoctorOptions,
) {
  const adapters = names.map(platform =>
    resolvePlatform(platforms, { ...options, platform }),
  )
  const targets = Object.entries(options.targets ?? {})
  const selected = new Set<string | undefined>(
    adapters.map(adapter => adapter.target),
  )

  for (const [key] of targets) {
    if (key !== 'ios' && key !== 'chrome' && !selected.has(key)) {
      throw new Error(`No selected platform accepts target ${key}`)
    }
  }

  const dir = options.reportDir ?? 'reports/mp-doctor'
  const scans: MpDoctorOptions[] = []

  for (const { name, target } of adapters) {
    scans.push({
      ...options,
      platform: name,
      ...(options.outDir !== undefined && {
        outDir: options.outDir.replaceAll('{platform}', name),
      }),
      reportDir: dir.includes('{platform}') ? dir : join(dir, '{platform}'),
      targets: Object.fromEntries(
        targets.filter(
          ([key]) => key === 'ios' || key === 'chrome' || key === target,
        ),
      ),
    })
  }

  return scans
}

/**
 * Share report, target and baseline flags between single and batch scans.
 * @param command - Scan command with its own positional arguments.
 * @returns Command ready for its action.
 */
function scanFlags(command: ReturnType<ReturnType<typeof cac>['command']>) {
  return command
    .option('--build-commit <hash>', 'Revision recorded in JSON')
    .option('--build-time <timestamp>', 'ISO build timestamp with time zone')
    .option('--build-version <label>', 'Application version recorded in JSON')
    .option('-c, --config <path>', 'Config file (default: mp-doctor.config.*)')
    .option(
      '-r, --report <format>',
      'Report formats (console, json, html, sarif, prompt). Repeat or separate with commas.',
      {
        type: [],
      },
    )
    .option(
      '--report-dir <dir>',
      'Report path, supports {platform} (default: reports/mp-doctor)',
    )
    .option('--new-only', 'Hide findings already in the baseline')
    .option(
      '--target <key=version>',
      'Set a target version by key. Repeat for multiple targets.',
      { type: [] },
    )
    .option('--include-file-sizes', 'Include all selected file sizes')
    .option('--include-references', 'Include static references in JSON reports')
    .option('--color', 'Force color output. Use --no-color to disable it.')
    .option('--ios <version>', 'iOS Safari version')
    .option('--chrome <version>', 'Chrome version')
    .option('--browserslist <query>', 'Minimum iOS Safari and Chrome versions')
    .option('--wechat <version>', 'WeChat base library version')
    .option('--douyin <version>', 'Douyin base library version')
    .option('--alipay <version>', 'Alipay base library version')
    .option('--qq <version>', 'QQ base library version')
    .option('--baidu <version>', 'Baidu base library version')
    .option('--xhs <version>', 'Xiaohongshu base library version')
    .option('--fail-on <level>', 'Failure threshold (error, warn, or never)')
    .option(
      '--baseline <file>',
      'Compare against an existing baseline, supports {platform}',
    )
    .option(
      '--update-baseline',
      'Update the baseline (default: mp-doctor.baseline.json)',
    )
}

/**
 * Register the default scan and its build, target and output flags.
 * @param cli - Command registry for this invocation.
 * @param platforms - Platform defaults used in help text and analysis.
 */
export function registerScan(
  cli: ReturnType<typeof cac>,
  platforms: PlatformRegistry,
) {
  scanFlags(
    cli
      .command(
        'batch <...platforms>',
        'Scan multiple platforms with separate report directories',
      )
      .option(
        '--out-dir <dir>',
        'Build directory pattern, supports {platform}',
      ),
  ).action(async (names: string[], raw: unknown) => {
    const scans = batchOptions(platforms, names, await readOptions(raw))
    const batch = analyzeBatch(platforms, scans, await reportWriter(raw))

    if (batch.failed) {
      process.exitCode = 1
    }
  })

  scanFlags(
    cli
      .command(
        '[outDir]',
        `Scan build artifacts (default: ${platforms[0].defaultOutDir})`,
      )
      .usage('[outDir] [options]'),
  )
    .option(
      '--platform <platform>',
      `Target platform (built-in: ${platforms.map(adapter => adapter.name).join(', ')}, default: ${platforms[0].name})`,
    )
    .option('-v, --version', 'Print the version')
    .action((dir: string | undefined, raw: unknown) =>
      check(platforms, dir, raw),
    )
}

/**
 * Attach build labels at output time so they never affect cached diagnostics.
 * @param raw - Command arguments before scan configuration is resolved.
 * @returns A writer shared by every platform in this invocation.
 */
async function reportWriter(raw: unknown) {
  const { buildCommit, buildTime, buildVersion } = v.parse(
    v.object({
      buildCommit: textOption('--build-commit'),
      buildTime: textOption('--build-time'),
      buildVersion: textOption('--build-version'),
    }),
    raw,
  )
  const build = v.parse(buildMetadata, {
    ...(buildCommit !== undefined && { commit: buildCommit }),
    ...(buildVersion !== undefined && { version: buildVersion }),
    ...(buildTime !== undefined && { time: buildTime }),
  })
  const { writeReport } = await import('@mp-doctor/reporter')

  return (report: Report, resolved: OutputOptions) =>
    writeReport(
      Object.keys(build).length ? { ...report, build } : report,
      resolved,
      logger.log,
    )
}
