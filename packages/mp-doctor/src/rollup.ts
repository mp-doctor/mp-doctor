import { MpDoctor } from './plugin'

/**
 * Create a Rollup plugin using the platforms registered by the main package.
 * @example
 * ```typescript
 * import doctor from 'mp-doctor/rollup'
 * const plugin = doctor({ reports: ['json'] })
 * ```
 */
const rollup = MpDoctor.rollup

export default rollup
export { rollup as 'module.exports' }
