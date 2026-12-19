import type {
  BatchReport,
  MpDoctorOptions,
  OutputOptions,
  PlatformRegistry,
  Report,
} from '@mp-doctor/types'
import { validatePaths } from './config/paths'
import { resolveOptions } from './config/resolve'
import { scanArtifacts } from './scan/artifacts'

/**
 * Validate all platforms and output destinations before any scan writes a baseline or report.
 * @param platforms - Registry shared by all jobs.
 * @param scans - Independent options, one per platform in execution order.
 * @param output - Optional handler called once per platform, including failed scans.
 * @returns Ordered reports and the combined failure status.
 * @example
 * ```typescript
 * import { analyzeBatch } from '@mp-doctor/core'
 * import { wechat } from '@mp-doctor/platform-wechat'
 * import { douyin } from '@mp-doctor/platform-douyin'
 * const result = analyzeBatch([wechat, douyin], [{ platform: wechat.name }, { platform: douyin.name }])
 * console.log(result.failed)
 * ```
 */
export function analyzeBatch(
  platforms: PlatformRegistry,
  scans: readonly MpDoctorOptions[],
  output?: (report: Report, options: OutputOptions) => void,
): BatchReport {
  if (!scans.length) {
    throw new Error('A batch requires at least one platform')
  }

  const jobs = scans.map(options =>
    resolveOptions(options, platforms, 'reports/mp-doctor/{platform}'),
  )
  const names = new Set<string>()

  for (const job of jobs) {
    if (names.has(job.platform)) {
      throw new Error(`Duplicate batch platform ${job.platform}`)
    }

    names.add(job.platform)
  }

  validatePaths(...jobs)

  // Run sequentially so each baseline update sees the previous platforms' changes.
  const reports = jobs.map(job => {
    const report = scanArtifacts(job)

    output?.(report, job)

    return report
  })

  return {
    reports,
    failed: reports.some(report => report.failed),
  }
}
