import type {
  MpDoctorOptions,
  PlatformAdapter,
  PlatformRegistry,
} from '@mp-doctor/types'
import * as v from 'valibot'
import { dictionary, recordOf } from '../../../../internal/validation'
import { definitionSchema, presetSchema } from './registry'

/**
 * Match file types by lowercase extension, including the leading dot.
 */
const extensions = v.optional(
  v.array(
    v.pipe(
      v.string(),
      v.regex(/^\.[^.\s/]+$/),
      v.check(ext => ext === ext.toLowerCase()),
    ),
  ),
)

/**
 * Validate adapters passed directly from JavaScript configs and preserve their hooks and platform data.
 */
const adapterSchema = v.object({
  name: v.pipe(v.string(), v.regex(/^\w[\w.-]*$/)),
  defaultOutDir: v.pipe(v.string(), v.nonEmpty()),
  extensions: v.optional(
    v.pipe(
      dictionary,
      v.object({
        scripts: extensions,
        styles: extensions,
        templates: extensions,
      }),
    ),
  ),
  target: v.optional(
    v.union([
      v.picklist(['ios', 'chrome']),
      v.pipe(v.string(), v.endsWith('BaseLibrary')),
    ]),
  ),
  host: v.optional(
    v.object({
      global: v.pipe(v.string(), v.nonEmpty()),
      globalVersions: v.optional(
        recordOf(
          v.union([
            v.literal(false),
            v.pipe(v.string(), v.regex(/^\d+(?:\.\d+)*$/)),
          ]),
        ),
      ),
      globalSamples: v.optional(
        v.pipe(
          dictionary,
          v.record(
            v.pipe(v.string(), v.regex(/^\d+(?:\.\d+)*$/)),
            recordOf(v.picklist(['supported', 'unsupported'])),
          ),
        ),
      ),
      probe: v.optional(v.string()),
      versions: recordOf(v.string()),
      rule: v.string(),
    }),
  ),
  rules: v.optional(recordOf(definitionSchema)),
  presets: v.optional(recordOf(presetSchema)),
  setup: v.optional(v.function()),
  cacheDependencies: v.optional(v.function()),
})

/**
 * Merge entry point and project platforms on each call. Default to the first platform from the entry point.
 * @param platforms - A single platform or a nonempty list of platforms.
 * @param options - Additional project platforms and the selected platform name.
 * @returns The original adapter for the selected platform. Throws on duplicate or unregistered names.
 * @example
 * ```typescript
 * import { resolvePlatform } from '@mp-doctor/core'
 * import { wechat } from '@mp-doctor/platform-wechat'
 * const demo = { name: 'demo', defaultOutDir: 'build' }
 * resolvePlatform(wechat, { platforms: [demo], platform: 'demo' }) // demo
 * ```
 */
export function resolvePlatform(
  platforms: PlatformAdapter | PlatformRegistry,
  options: Pick<MpDoctorOptions, 'platform' | 'platforms'> = {},
) {
  const builtin: PlatformRegistry =
    'name' in platforms ? [platforms] : platforms
  const registry = new Map<string, PlatformAdapter>()

  // JavaScript callers can bypass the nonempty tuple constraint.
  if (!builtin.length) {
    throw new Error('A default platform is required')
  }

  for (const adapter of [...builtin, ...(options.platforms ?? [])]) {
    v.parse(adapterSchema, adapter)

    if (registry.has(adapter.name)) {
      throw new Error(`Duplicate platform ${adapter.name}`)
    }

    registry.set(adapter.name, adapter)
  }

  const name = options.platform ?? builtin[0].name
  const adapter = registry.get(name)

  if (!adapter) {
    throw new Error(
      `Unknown platform ${name}. Available platforms: ${[...registry.keys()].join(', ')}`,
    )
  }

  return adapter
}
