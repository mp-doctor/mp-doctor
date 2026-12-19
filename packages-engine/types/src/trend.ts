import type { Finding } from './diagnostics'
import type { ReportSnapshot, MeasurementChange } from './report'

/**
 * Optional identifiers supplied by the build pipeline.
 */
export interface BuildMetadata {
  /**
   * Revision identifier in build order.
   */
  commit?: string
  /**
   * ISO timestamp with an explicit UTC offset.
   */
  time?: string
  /**
   * Application release label.
   */
  version?: string
}

/**
 * Ordering and labels used for the timeline.
 */
export type TrendAxis = 'input' | keyof BuildMetadata

/**
 * One occurrence at its original source location when available.
 */
export interface TrendRisk extends Pick<
  Finding,
  'rule' | 'feature' | 'severity' | 'file' | 'line' | 'column'
> {
  /**
   * Baseline identity shared across line shifts.
   */
  fingerprint: string
}

/**
 * Measurements for a single point on the timeline.
 */
export interface TrendBuild extends Pick<
  ReportSnapshot,
  'build' | 'files' | 'packages' | 'targets'
> {
  /**
   * One-based input number or the selected metadata field.
   */
  label: string
  /**
   * Sum of all package sizes.
   */
  totalBytes: number
  /**
   * Complete dependency sizes when collected.
   */
  dependencies?: Record<string, number>
  /**
   * Availability of the full file inventory.
   */
  hasFileSizes: boolean
  /**
   * Risks grouped by their relationship to the preceding build.
   */
  risks: Record<'initial' | 'added' | 'persistent' | 'resolved', TrendRisk[]>
}

/**
 * Strictly increasing measurements spanning at least three builds.
 */
export interface GrowthRun extends MeasurementChange {
  /**
   * Inventory being measured.
   */
  kind: 'file' | 'dependency'
  /**
   * Build-relative path or npm package name.
   */
  name: string
  /**
   * One-based position of the starting measurement.
   */
  start: number
  /**
   * One-based position of the last increase.
   */
  end: number
}

/**
 * Ordered history for one platform.
 */
export interface ReportTrend {
  /**
   * Common adapter identifier.
   */
  platform: string
  /**
   * Selected ordering.
   */
  by: TrendAxis
  /**
   * Snapshots in display order.
   */
  builds: TrendBuild[]
  /**
   * Completed and ongoing increases, largest byte gain first.
   */
  growth: GrowthRun[]
}
