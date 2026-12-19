import { MpDoctor } from './core'

/**
 * Create a Rollup plugin that checks artifacts after the build writes them to disk.
 *
 * @example
 * ```typescript
 * import MpDoctor from 'mp-doctor/rollup'
 *
 * const plugin = MpDoctor({ outDir: 'dist/build/mp-weixin' })
 * ```
 */
const rollup: typeof MpDoctor.rollup = MpDoctor.rollup

export default rollup
export { rollup as 'module.exports' }
