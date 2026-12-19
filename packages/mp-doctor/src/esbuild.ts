import { MpDoctor } from './plugin'

/**
 * Create an esbuild plugin using the platforms registered by the main package.
 * @example
 * ```typescript
 * import doctor from 'mp-doctor/esbuild'
 * const plugin = doctor({ reports: ['json'] })
 * ```
 */
const esbuild = MpDoctor.esbuild

export default esbuild
export { esbuild as 'module.exports' }
