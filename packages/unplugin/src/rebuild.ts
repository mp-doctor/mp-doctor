import process from 'node:process'
import { compareReports, createIncrementalAnalyzer } from '@mp-doctor/core'
import { writeReport } from '@mp-doctor/reporter'
import type {
  BuildMode,
  BuildScanResult,
  MpDoctorOptions,
  MpDoctorPluginOptions,
  PlatformRegistry,
} from '@mp-doctor/types'

/**
 * Resolve the profile before inferring output paths. Explicit rule and target
 * entries override individual keys while arrays replace their base values.
 * @param options - Shared scan settings.
 * @param profile - Overrides for the selected mode.
 * @returns Options accepted by core's strict scanner schema.
 */
export function mergeProfile(
  options: MpDoctorOptions,
  profile?: MpDoctorOptions,
): MpDoctorOptions {
  return {
    ...options,
    ...profile,
    ...(profile?.rules && { rules: { ...options.rules, ...profile.rules } }),
    ...(profile?.targets && {
      targets: { ...options.targets, ...profile.targets },
    }),
  }
}

/**
 * Retain only comparison inputs and isolate them from mutations in user callbacks.
 * @param report - Completed scan before invoking the callback.
 * @returns Private snapshot without reference graphs or other presentation data.
 */
function snapshot({
  platform,
  targets,
  files,
  packages,
  findings,
  sizeAnalysis,
}: BuildScanResult['report']) {
  const { fileSizes, dependencies, duplicateBytes } = sizeAnalysis ?? {}

  return {
    ...structuredClone({
      platform,
      targets,
      files,
      packages,
      findings,
    }),
    sizeAnalysis: {
      ...(duplicateBytes !== undefined && { duplicateBytes }),
      ...(fileSizes && {
        fileSizes: fileSizes.map(({ file, bytes }) => ({
          file,
          bytes,
        })),
      }),
      ...(dependencies && {
        dependencies: dependencies.map(({ name, bytes }) => ({
          name,
          bytes,
        })),
      }),
    },
  }
}

/**
 * Keep one private comparison snapshot per plugin, independent of the baseline.
 * @param platforms - Adapters registered by the plugin factory.
 * @param onScan - Optional notification after report output.
 * @param quietRebuilds - Skip identical terminal output on consecutive builds.
 * @returns Build check that waits for the callback before enforcing the threshold.
 */
export function createBuildCheck(
  platforms: PlatformRegistry,
  onScan: MpDoctorPluginOptions['onScan'],
  quietRebuilds = false,
) {
  let previous: Parameters<typeof compareReports>[0] | undefined
  let lastKey: string | undefined
  let lastMessage: string | undefined
  const analyze = createIncrementalAnalyzer(platforms)

  return async (settings: MpDoctorOptions, mode: BuildMode) => {
    let event: BuildScanResult | undefined
    let failure: Error | undefined

    analyze(settings, (report, output) => {
      const { platform } = report
      const key = JSON.stringify([mode, platform, output.outDir])
      const sameBuild = lastKey === key
      let message: string | undefined

      const start = performance.now()

      writeReport(report, output, text => {
        if (!quietRebuilds || !sameBuild || text !== lastMessage) {
          process.stdout.write(`${text}\n`)
        }

        message = text
      })

      const reportMs = performance.now() - start

      lastKey = key
      lastMessage = quietRebuilds ? message : undefined

      if (report.failed) {
        failure = new Error(
          `[mp-doctor] Failure threshold reached (${report.summary.new} new ${report.summary.new === 1 ? 'finding' : 'findings'})`,
        )
      }

      if (onScan) {
        const comparison =
          sameBuild && previous ? compareReports(previous, report) : undefined

        previous = snapshot(report)
        event = {
          mode,
          outDir: output.outDir,
          report,
          stats: {
            ...output.stats,
            timings: { ...output.stats.timings, report: reportMs },
          },
          ...(comparison && { comparison }),
        }
      }
    })

    if (event) {
      await onScan?.(event)
    }

    if (failure) {
      throw failure
    }
  }
}
