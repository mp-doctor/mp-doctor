import { createPresets } from '@mp-doctor/presets'
import type { HostApi, PlatformAdapter, RuleDefinition } from '@mp-doctor/types'
import { setupPageChecks } from './adapter'
import { browserGlobals } from './globals'
import { hostVersions } from './host'
import { runtimeSupport } from './runtime'
import type { TemplateOptions } from './template'

/**
 * Platform conventions and offline compatibility data for manifest-based builds.
 */
interface PagePlatform extends Omit<TemplateOptions, 'versions'> {
  /**
   * Global object that exposes host APIs and canIUse.
   */
  global: string
  /**
   * Platform-specific globals in addition to the common browser restrictions.
   */
  globalVersions?: HostApi['globalVersions']
  /**
   * Additional script and style suffixes beyond JavaScript and CSS.
   */
  extensions: Pick<
    NonNullable<PlatformAdapter['extensions']>,
    'scripts' | 'styles'
  >
  /**
   * Minimum base library versions by method and template feature.
   */
  data: { apis: Record<string, string>; components: Record<string, string> }
}

/**
 * Preserve literal names, target keys and per-rule options for defineConfig.
 * @template Name - Built-in platform identifier.
 * @template Target - Base library key for this platform.
 * @template Rules - Definitions retaining each rule's option schema.
 * @param options - File, template and manifest conventions for one platform.
 * @returns An adapter with its own presets and per-build manifest index.
 */
export function createPagePlatform<
  Name extends string,
  Target extends `${string}BaseLibrary`,
  Rules extends Record<string, RuleDefinition>,
>(
  options: PagePlatform & {
    name: Name
    target: Target
    rules: Rules
  },
) {
  const { name, target, namespace, rules, data, extension } = options
  const { recommended, strict } = createPresets(rules)
  const template = {
    ...options,
    versions: new Map(Object.entries(data.components)),
  }
  const adapter: Omit<PlatformAdapter, 'name' | 'target' | 'rules'> & {
    name: Name
    target: Target
    rules: Rules
  } = {
    name,
    target,
    rules,
    defaultOutDir: `dist/build/${name}`,
    extensions: { ...options.extensions, templates: [extension] },
    host: {
      global: options.global,
      globalSamples: runtimeSupport(name),
      globalVersions: { ...browserGlobals, ...options.globalVersions },
      probe: 'canIUse',
      ...hostVersions(data.apis),
      rule: `${namespace}/api-version`,
    },
    presets: {
      [`${namespace}/recommended`]: recommended,
      [`${namespace}/strict`]: strict,
    },
    /**
     * Revisit templates when global or local component declarations change.
     * @param filename - Relative artifact path.
     * @param kind - File type assigned by the scanner.
     * @returns Manifest dependencies or undefined to force a full visit.
     * @example
     * ```typescript
     * import { qq } from '@mp-doctor/platform-qq'
     * qq.cacheDependencies?.('home.qml', 'template') // ['app.json', 'home.json']
     * ```
     */
    cacheDependencies(filename, kind) {
      // A derived adapter can replace hooks and acquire unrelated dependencies.
      if (this !== adapter || kind === 'json' || kind === 'asset') {
        return undefined
      }

      return kind === 'template'
        ? ['app.json', `${filename.slice(0, -extension.length)}.json`]
        : ['app.json']
    },
    /**
     * Check registered pages, components and dependencies for one build.
     * @param context - File index and active subscriptions.
     * @returns Platform hooks scoped to this build.
     * @example
     * ```typescript
     * import { baidu } from '@mp-doctor/platform-baidu'
     * import type { PlatformContext } from '@mp-doctor/types'
     * declare const context: PlatformContext
     * baidu.setup?.(context).owner?.('app.js') // ''
     * ```
     */
    setup(context) {
      return setupPageChecks(context, template)
    },
  }

  return adapter
}
