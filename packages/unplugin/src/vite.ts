import { MpDoctor } from './core'

/**
 * Create a Vite plugin that checks artifacts after the build writes them to disk.
 *
 * @example
 * ```typescript
 * import MpDoctor from 'mp-doctor/vite'
 *
 * const plugin = MpDoctor({ outDir: 'dist/build/mp-weixin' })
 * ```
 */
const vite: typeof MpDoctor.vite = MpDoctor.vite

export default vite
export { vite as 'module.exports' }
