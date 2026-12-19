import { MpDoctor } from './plugin'

/**
 * Create a Rspack plugin using the platforms registered by the main package.
 * @example
 * ```typescript
 * import doctor from 'mp-doctor/rspack'
 * const plugin = doctor({ reports: ['json'] })
 * ```
 */
const rspack = MpDoctor.rspack

export default rspack
export { rspack as 'module.exports' }
