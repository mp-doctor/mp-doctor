import { MpDoctor } from './plugin'

/**
 * Create a webpack plugin using the platforms registered by the main package.
 * @example
 * ```typescript
 * import doctor from 'mp-doctor/webpack'
 * const plugin = doctor({ reports: ['json'] })
 * ```
 */
const webpack = MpDoctor.webpack

export default webpack
export { webpack as 'module.exports' }
