import type { MpDoctorOptions } from './config'
import type { Report, ReportComparison, ScanStats } from './report'

/**
 * Build profiles shared by the bundler integrations.
 */
export type BuildMode = 'development' | 'production'

/**
 * Results delivered after writing reports and before enforcing the failure threshold.
 */
export interface BuildScanResult {
  /**
   * Profile selected for this build.
   */
  mode: BuildMode
  /**
   * Absolute path of the scanned artifacts.
   */
  outDir: string
  /**
   * Full report before display filters.
   */
  report: Report
  /**
   * Work performed by this scan.
   */
  stats: ScanStats
  /**
   * Changes since the preceding scan of the same output, platform and mode.
   * Omitted on first use and when switching builds.
   */
  comparison?: ReportComparison
}

/**
 * Bundler-only settings in addition to the shared scanner options.
 */
export interface MpDoctorPluginOptions extends MpDoctorOptions {
  /**
   * Override the bundler mode and NODE_ENV for this instance.
   */
  mode?: BuildMode
  /**
   * Scan overrides for development builds.
   */
  development?: MpDoctorOptions
  /**
   * Scan overrides for production builds.
   */
  production?: MpDoctorOptions
  /**
   * Suppress consecutive identical console reports for the same build.
   * @default false
   */
  quietRebuilds?: boolean
  /**
   * Receive every completed scan, including those that trigger a build failure.
   * The bundler waits for a returned promise.
   */
  onScan?: (result: BuildScanResult) => void | Promise<void>
}
