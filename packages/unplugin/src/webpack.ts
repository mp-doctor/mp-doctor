import { MpDoctor } from './core'

/**
 * Create a webpack plugin that checks artifacts after the build writes them to disk.
 *
 * @example
 * ```typescript
 * import MpDoctor from 'mp-doctor/webpack'
 *
 * const plugin = MpDoctor({ outDir: 'dist/build/mp-weixin' })
 * ```
 */
const webpack: typeof MpDoctor.webpack = MpDoctor.webpack

export default webpack
export { webpack as 'module.exports' }
