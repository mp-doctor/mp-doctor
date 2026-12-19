import { MpDoctor } from './plugin'

/**
 * Create a Bun plugin using the platforms registered by the main package.
 * @example
 * ```typescript
 * import doctor from 'mp-doctor/bun'
 * const plugin = doctor({ reports: ['json'] })
 * ```
 */
const bun = MpDoctor.bun

export default bun
export { bun as 'module.exports' }
