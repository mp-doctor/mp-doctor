import { platforms } from '@mp-doctor/platforms'
import { createMpDoctor } from './factory'

/**
 * The standalone package defaults to WeChat and lets projects register other platforms.
 * @example
 * ```typescript
 * import { MpDoctor } from '@mp-doctor/unplugin'
 *
 * const plugin = MpDoctor.vite({ reports: ['console', 'json'] })
 * ```
 */
export const MpDoctor = createMpDoctor(platforms)
