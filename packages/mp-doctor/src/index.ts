export {
  analyze,
  analyzeBatch,
  defineConfig,
  resolveConfig,
  run,
  runBatch,
} from './core'
export { MpDoctor as default, MpDoctor } from './plugin'
export type * from '@mp-doctor/types'
export type { ProjectConfig } from './config'
export {
  analyzeTrend,
  compareReports,
  parseReportSnapshot,
  parseReportReferences,
  createReferenceGraph,
  findReferenceChains,
} from '@mp-doctor/core'
export { platforms } from '@mp-doctor/platforms'
