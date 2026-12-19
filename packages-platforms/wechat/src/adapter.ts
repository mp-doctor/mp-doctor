import { createPresets } from '@mp-doctor/presets'
import type {
  FileKind,
  PlatformAdapter,
  PlatformContext,
  PlatformHooks,
} from '@mp-doctor/types'
import { reportsMissing } from '../../_shared/component'
import { browserGlobals } from '../../_shared/globals'
import { hostVersions } from '../../_shared/host'
import { navigation } from '../../_shared/routes'
import { runtimeSupport } from '../../_shared/runtime'
import versions from './data/wechat.json'
import { hostChecks } from './deprecated'
import { inspectManifest, createManifestLoader } from './manifest'
import { indexPackages } from './packages'
import { rules } from './rules'
import { selectorChecks, skylineStyles } from './styles'
import { template } from './template'

/**
 * Component checks that require WXML even when reference tracking is off.
 */
const templateEvents = [
  'wechat/component-version',
  'wechat/attribute-version',
  'wechat/event-version',
  'wechat/renderer',
  'wechat/image-mode',
]

/**
 * Reference checks cover all text file types. Template and selector rules read matching manifests
 * on demand without scanning every JSON file.
 * @param context - Event subscriptions and optional dependency collector.
 * @param resolve - Resolve component scripts against the build index.
 * @returns File types to check on this platform and hooks required by the shared analyzer.
 */
function checks(
  context: PlatformContext,
  resolve: ReturnType<typeof indexPackages>['resolveLink'],
) {
  const { events, recordReference } = context
  const listens = (...ids: string[]) =>
    !events || ids.some(id => events.has(id))
  const links = listens('wechat/missing-reference', 'wechat/cross-package')
  const routes =
    Boolean(recordReference) ||
    listens('wechat/unregistered-page', 'wechat/invalid-tabbar-route')
  const selectors = listens(
    'wechat/component-selector',
    'wechat/unsupported-selector',
  )
  const wxs = listens('wechat/wxs-syntax')
  const inspectKinds: FileKind[] = []

  if (
    recordReference ||
    links ||
    listens(
      'parse/error',
      'wechat/project-version',
      'wechat/minification',
      'wechat/invalid-component',
      'wechat/duplicate-page',
      'wechat/invalid-entry-page',
      'wechat/invalid-tabbar',
      'wechat/invalid-preload-rule',
    )
  ) {
    inspectKinds.push('json')
  }

  if (links || routes || wxs || listens(...templateEvents)) {
    inspectKinds.push('template')
  }

  if (listens('wechat/skyline-style')) {
    inspectKinds.push('style')
  }

  return {
    deprecated: listens('wechat/deprecated-api'),
    trackUsage: listens('wechat/component-use'),
    components: componentChecks(context, listens, resolve),
    wxs,
    links,
    routes,
    selectors,
    inspectKinds,
  }
}

/**
 * Always build the subpackage index and select other checks based on this scan's subscriptions.
 * @param context - Files, subscriptions, and target versions.
 * @returns Analysis hooks for WeChat build artifacts.
 */
function setup(context: PlatformContext): PlatformHooks {
  const { files, read, targets } = context
  const load = createManifestLoader(read)
  const app = load('app.json').config
  const index = indexPackages(context, app ?? {})
  const enabled = checks(context, index.resolveLink)
  const navigate =
    enabled.routes && app
      ? navigation(index.routes, context, 'wechat')
      : undefined

  function manifest(file: string) {
    const path = file.replace(/\.(?:wxml|wxss)$/i, '.json')

    return files.has(path) ? (load(path).config ?? {}) : {}
  }

  function skyline(file: string) {
    return (
      /\.wxss$/i.test(file) &&
      index.renderer(file, manifest(file)) === 'skyline'
    )
  }

  return {
    ...hostChecks(enabled.deprecated, navigate?.hostCall),
    ...(enabled.links && { check: index.check }),
    ...(enabled.selectors && { selector: selectorChecks(manifest, skyline) }),
    ...index.packageHooks,
    inspectKinds: enabled.inspectKinds,

    inspect(file, emit, link) {
      const { filename, kind, code } = file

      if (kind === 'json') {
        inspectManifest(
          filename,
          code,
          {
            trackUsage: enabled.trackUsage,
            routes: index.routes,
            load,
            link,
            components: enabled.components,
            target: targets.wechatBaseLibrary,
          },
          emit,
        )
      } else if (kind === 'template') {
        const local = manifest(filename)

        template(code, link, emit, {
          trackUsage: enabled.trackUsage,
          renderer: index.renderer(filename, local),
          custom: index.customTags(local),
          wxs: enabled.wxs,
          navigate: destination => navigate?.check(filename, destination, emit),
        })
      } else if (kind === 'style' && skyline(filename)) {
        skylineStyles(file, emit)
      }
    },
  }
}

/**
 * Select only the two presets for WeChat checks.
 */
const { recommended, strict } = createPresets(rules)

/**
 * File types, base library version tables, and platform rules for WeChat Mini Programs.
 */
export const wechat: Omit<PlatformAdapter, 'rules' | 'name' | 'target'> & {
  /**
   * Built-in ID used for configuration inference.
   */
  name: 'mp-weixin'
  /**
   * Base library field accepted by this adapter.
   */
  target: 'wechatBaseLibrary'
  /**
   * Platform rules with their individual option types.
   */
  rules: typeof rules
} = {
  name: 'mp-weixin',
  defaultOutDir: 'dist/build/mp-weixin',
  target: 'wechatBaseLibrary',
  extensions: { scripts: ['.wxs'], styles: ['.wxss'], templates: ['.wxml'] },
  host: {
    global: 'wx',
    globalSamples: runtimeSupport('mp-weixin'),
    globalVersions: {
      ...browserGlobals,
      fetch: false,
      // Plugin support and access to the host's exports shipped separately.
      requirePlugin: '1.9.6',
      requireMiniProgram: '2.11.1',
    },
    probe: 'canIUse',
    ...hostVersions(versions),
    rule: 'wechat/api-version',
  },
  rules,
  presets: { 'wechat/recommended': recommended, 'wechat/strict': strict },
  /**
   * Include the manifests used for package ownership, renderer selection and component checks.
   * @param filename - Artifact path relative to the build directory.
   * @param kind - File type assigned by the scanner.
   * @returns Manifest paths, or undefined for files that must be visited every time.
   * @example
   * ```typescript
   * import { wechat } from '@mp-doctor/platform-wechat'
   * wechat.cacheDependencies?.('home.wxml', 'template') // ['app.json', 'home.json']
   * ```
   */
  cacheDependencies(filename, kind) {
    // Derived adapters may add stateful hooks. App manifest checks also depend on the page index.
    if (this !== wechat || kind === 'json' || kind === 'asset') {
      return undefined
    }

    if (kind === 'template' || kind === 'style') {
      return ['app.json', filename.replace(/\.(?:wxml|wxss)$/i, '.json')]
    }

    return ['app.json']
  },
  setup,
}

/**
 * Coordinate missing script diagnostics with the reference checker.
 * @param context - Build file index.
 * @param listens - Subscription lookup for the current scan.
 * @param resolve - Resolve declared scripts for this scan.
 * @returns Component validation settings when enabled.
 */
function componentChecks(
  context: PlatformContext,
  listens: (id: string) => boolean,
  resolve: ReturnType<typeof indexPackages>['resolveLink'],
) {
  return listens('wechat/invalid-component')
    ? {
        resolve,
        namespace: 'wechat',
        extension: '.wxml',
        files: context.files,
        read: context.read,
        reportsMissing: reportsMissing(context, 'wechat'),
      }
    : undefined
}
