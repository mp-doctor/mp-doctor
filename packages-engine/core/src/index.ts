export { analyze, createIncrementalAnalyzer } from './analyze'
export { resolveConfig } from './config/snapshot'
export { resolvePlatform } from './config/platform'
export { formats, threshold, PLUGIN_NAME } from './config/schema'
export type {
  PlatformAdapter,
  PlatformRegistry,
  PlatformHooks,
  MpDoctorOptions,
  ConfigSnapshot,
  ResolvedConfig,
  Report,
  BatchReport,
  ReportComparison,
  ReportSnapshot,
  ScanStats,
  ReferenceChainOptions,
  ReferenceChainResult,
} from '@mp-doctor/types'
export { createReferenceGraph, findReferenceChains } from '@mp-doctor/rule-sdk'
export { compareReports } from './diagnostics/compare'
export { analyzeBatch } from './batch'
export {
  parseReportSnapshot,
  parseReportReferences,
} from './diagnostics/snapshot'
export { isScanError } from './scan/artifacts'
export { analyzeTrend } from './diagnostics/trend'
