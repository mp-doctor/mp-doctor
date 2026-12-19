import { MpDoctor } from './core'

/**
 * Create a Rspack plugin that checks artifacts after the build writes them to disk.
 *
 * @example
 * ```typescript
 * import MpDoctor from 'mp-doctor/rspack'
 *
 * const plugin = MpDoctor({ outDir: 'dist/build/mp-weixin' })
 * ```
 */
const rspack: typeof MpDoctor.rspack = MpDoctor.rspack

export default rspack
export { rspack as 'module.exports' }
