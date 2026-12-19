import { MpDoctor } from './plugin'

/**
 * Create a Rolldown plugin using the platforms registered by the main package.
 * @example
 * ```typescript
 * import doctor from 'mp-doctor/rolldown'
 * const plugin = doctor({ reports: ['json'] })
 * ```
 */
const rolldown = MpDoctor.rolldown

export default rolldown
export { rolldown as 'module.exports' }
