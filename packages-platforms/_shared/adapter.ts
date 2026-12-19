import type {
  MatchEmitter,
  DependencyHandler,
  FileKind,
  PlatformContext,
  PlatformHooks,
} from '@mp-doctor/types'
import * as v from 'valibot'
import { dictionary } from '../../internal/validation'
import {
  checkComponent,
  reportsMissing,
  type ComponentIndex,
} from './component'
import { jsonLocator } from './json'
import {
  createManifestLoader,
  linkComponents,
  usingComponents,
} from './manifest'
import { pageFields, registrations, checkRegistrations } from './pages'
import { createReferenceChecks } from './references'
import { navigation } from './routes'
import { checkTabs } from './tabs'
import { inspectTemplate, type TemplateOptions } from './template'

/**
 * Component names can override built-in template tags at either scope.
 */
const schema = v.object({
  component: v.optional(v.boolean()),
  usingComponents,
})

/**
 * Read page registrations only from app.json.
 */
const appSchema = v.pipe(
  dictionary,
  v.object({
    ...schema.entries,
    ...pageFields,
    tabBar: v.optional(
      v.pipe(
        dictionary,
        v.object({
          list: v.optional(
            v.array(
              v.object({
                pagePath: v.string(),
                iconPath: v.optional(v.string()),
                selectedIconPath: v.optional(v.string()),
              }),
            ),
          ),
          items: v.optional(
            v.array(
              v.object({
                pagePath: v.string(),
                icon: v.optional(v.string()),
                activeIcon: v.optional(v.string()),
              }),
            ),
          ),
        }),
      ),
    ),
  }),
)

/**
 * Select manifest and template checks independently of shared script and style analysis.
 * @param context - Event subscriptions and optional reference collection.
 * @param namespace - Rule prefix of the selected platform.
 * @returns Required file types and whether to check reference validity.
 */
function checks(
  { events, recordReference }: PlatformContext,
  namespace: string,
) {
  const listens = (...names: string[]) =>
    !events || names.some(name => events.has(`${namespace}/${name}`))
  const missing = listens('missing-reference')
  const links = missing || listens('cross-package')
  const references = links || Boolean(recordReference)
  const routes =
    Boolean(recordReference) ||
    listens('unregistered-page', 'invalid-tabbar-route')
  const components = listens('invalid-component')
  const inspectKinds: FileKind[] = []
  const manifests = [
    references,
    components,
    listens('duplicate-page', 'invalid-tabbar'),
    events?.has('parse/error'),
  ]

  if (manifests.includes(true)) {
    inspectKinds.push('json')
  }

  if (references || routes || listens('component-version')) {
    inspectKinds.push('template')
  }

  return {
    links,
    components,
    routes,
    inspectKinds,
  }
}

/**
 * Index normalized declarations once for script calls, navigators and app.json.
 * @param app - Validated app manifest.
 * @param context - Available build files and reference collector.
 * @param options - Platform file and event conventions.
 * @returns Page and tab sets with a manifest visitor.
 */
function pageIndex(
  app: Manifest,
  context: PlatformContext,
  options: TemplateOptions,
) {
  const { namespace, extension, tabField } = options
  const { files, recordReference } = context
  const entries = registrations(app)
  const pages = new Set(entries.map(entry => entry.page))
  const items = app.tabBar?.[tabField] ?? []
  const tabs = new Set(items.map(item => item.pagePath))

  function check(locate: ReturnType<typeof jsonLocator>, emit: MatchEmitter) {
    const output = { files, locate, emit, recordReference, pages }

    checkRegistrations(entries, output, extension, namespace)

    if (recordReference) {
      for (const [index, { pagePath }] of items.entries()) {
        const to = `${pagePath}.js`

        if (pages.has(pagePath) && files.has(to)) {
          recordReference({
            from: 'app.json',
            to,
            kind: 'route',
            offset: locate(['tabBar', tabField, index, 'pagePath']),
          })
        }
      }
    }

    checkTabs(items, output, namespace, tabField)
  }

  return {
    pages,
    tabs,
    check,
  }
}

/**
 * Build a per-scan package index and validate page declarations and local dependencies.
 * @param context - Indexed artifacts, options and incremental dependency tracking.
 * @param options - Template syntax, version table and event namespace.
 * @returns Platform hooks for the shared analyzer.
 */
export function setupPageChecks(
  context: PlatformContext,
  options: TemplateOptions,
): PlatformHooks {
  const { namespace, extension } = options
  const { files, read } = context
  const load = createManifestLoader<Manifest>(read, appSchema, schema)
  const manifest = load('app.json').config
  const app = manifest ?? {}
  const pages = pageIndex(app, context, options)
  const index = createReferenceChecks(context, app, namespace)
  const enabled = checks(context, namespace)
  const navigate =
    enabled.routes && manifest
      ? navigation(pages, context, namespace)
      : undefined
  const componentIndex = {
    namespace,
    extension,
    files,
    read,
    resolve: index.resolveLink,
    reportsMissing: reportsMissing(context, namespace),
  }

  return {
    ...index.packageHooks,
    ...(navigate && { hostCall: navigate.hostCall }),
    inspectKinds: enabled.inspectKinds,
    ...(enabled.links && { check: index.check }),

    inspect({ filename, kind, code }, emit, link) {
      if (kind === 'template') {
        const custom = componentNames(filename, extension, app, { load, files })

        inspectTemplate(
          {
            code,
            custom,
            navigate(destination) {
              return navigate?.check(filename, destination, emit)
            },
          },
          options,
          emit,
          link,
        )

        return
      }

      inspectJson(
        { filename, code, emit, link },
        {
          load,
          pages,
          componentIndex: enabled.components ? componentIndex : undefined,
        },
      )
    },
  }
}

/**
 * Validated page, tab bar and component settings.
 */
type Manifest = v.InferOutput<typeof appSchema>

/**
 * Cached lookup shared by the manifest and template visitors.
 */
type ManifestLoader = ReturnType<typeof createManifestLoader<Manifest>>

/**
 * Read custom component names at both scopes before interpreting built-in tags.
 * @param filename - Template artifact path.
 * @param extension - Template suffix.
 * @param app - Global component declarations.
 * @param index - Available artifacts and manifest cache.
 * @returns Names that shadow native components.
 */
function componentNames(
  filename: string,
  extension: string,
  app: Manifest,
  { load, files }: { load: ManifestLoader; files: Set<string> },
) {
  const path = `${filename.slice(0, -extension.length)}.json`
  const local = files.has(path) ? load(path).config : undefined

  return new Set([
    ...Object.keys(app.usingComponents ?? {}),
    ...Object.keys(local?.usingComponents ?? {}),
  ])
}

/**
 * Validate page registrations and local component declarations at their JSON tokens.
 * @param input - File and event handlers for one manifest.
 * @param context - Per-build manifest cache and validation indexes.
 */
function inspectJson(
  {
    filename,
    code,
    emit,
    link,
  }: {
    filename: string
    code: string
    emit: MatchEmitter
    link: DependencyHandler
  },
  {
    load,
    pages,
    componentIndex,
  }: {
    load: ManifestLoader
    pages: ReturnType<typeof pageIndex>
    componentIndex: ComponentIndex | undefined
  },
) {
  const { config, error } = load(filename, code)

  if (error) {
    emit('parse/error', error.offset, { feature: error.feature })

    return
  }

  const locate = jsonLocator(code)

  if (filename === 'app.json') {
    pages.check(locate, emit)
  }

  linkComponents(
    config?.usingComponents,
    locate,
    (script, offset, referenceKind) => {
      link(script, offset, referenceKind)

      if (componentIndex) {
        checkComponent(
          { index: componentIndex, load, file: filename },
          script,
          offset,
          emit,
        )
      }
    },
  )
}
