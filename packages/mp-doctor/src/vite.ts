import { MpDoctor } from './plugin'

/**
 * Create a Vite plugin using the platforms registered by the main package.
 * @example
 * ```typescript
 * import doctor from 'mp-doctor/vite'
 * const plugin = doctor({ reports: ['json'] })
 * ```
 */
const vite = MpDoctor.vite

export default vite
export { vite as 'module.exports' }
