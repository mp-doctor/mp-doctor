import { MpDoctor } from './core'

/**
 * Create a Rolldown plugin that checks artifacts after the build writes them to disk.
 *
 * @example
 * ```typescript
 * import MpDoctor from 'mp-doctor/rolldown'
 *
 * const plugin = MpDoctor({ outDir: 'dist/build/mp-weixin' })
 * ```
 */
const rolldown: typeof MpDoctor.rolldown = MpDoctor.rolldown

export default rolldown
export { rolldown as 'module.exports' }
