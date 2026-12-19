import { MpDoctor } from './core'

/**
 * Create an esbuild plugin that checks artifacts after the build writes them to disk.
 *
 * @example
 * ```typescript
 * import MpDoctor from 'mp-doctor/esbuild'
 *
 * const plugin = MpDoctor({ outDir: 'dist/build/mp-weixin' })
 * ```
 */
const esbuild: typeof MpDoctor.esbuild = MpDoctor.esbuild

export default esbuild
export { esbuild as 'module.exports' }
