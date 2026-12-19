import { MpDoctor } from './core'

/**
 * Create a Bun plugin that checks artifacts after the build writes them to disk.
 *
 * @example
 * ```typescript
 * import MpDoctor from '@mp-doctor/unplugin/bun'
 *
 * const plugin = MpDoctor({ outDir: 'dist/build/mp-weixin' })
 * ```
 */
const bun: typeof MpDoctor.bun = MpDoctor.bun

export default bun
export { bun as 'module.exports' }
