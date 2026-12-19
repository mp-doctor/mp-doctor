import type { MatchEmitter, DependencyHandler } from '@mp-doctor/types'
import * as v from 'valibot'
import { dictionary } from '../../../internal/validation'
import { checkComponent, type ComponentIndex } from '../../_shared/component'
import { jsonLocator } from '../../_shared/json'
import {
  createManifestLoader as createLoader,
  linkComponents,
  usingComponents,
} from '../../_shared/manifest'
import type { pageIndex } from './pages'
import { pageFields } from './pages'
import { inspectProjectConfig } from './project-config'

/**
 * Extract only the fields needed for analysis and preserve custom data in other JSON files.
 */
const schema = v.object({
  componentPlaceholder: v.optional(v.unknown()),
  component: v.optional(v.boolean()),
  renderer: v.optional(v.string()),
  usingComponents,
})

/**
 * Only app.json defines page registrations and navigation settings.
 */
const appSchema = v.pipe(
  dictionary,
  v.object({
    ...schema.entries,
    ...pageFields,
  }),
)

/**
 * App configuration with validated fields.
 */
export type Manifest = v.InferOutput<typeof appSchema>

/**
 * Cache validated WeChat app and component configurations for one scan.
 * @param read - Read manifests by build-relative path.
 * @returns A lookup for parsed WeChat manifests.
 */
export function createManifestLoader(read: (file: string) => string) {
  return createLoader<Manifest>(read, appSchema, schema)
}

/**
 * Validate component settings, skipping plugin URLs and special placeholders.
 * @param file - Current JSON file.
 * @param code - Configuration text.
 * @param context - Page registrations, manifest reader, component usage and reference checks.
 * @param emit - Record a finding.
 */
export function inspectManifest(
  file: string,
  code: string,
  context: {
    trackUsage: boolean
    routes: ReturnType<typeof pageIndex>
    load: ReturnType<typeof createManifestLoader>
    components: ComponentIndex | undefined
    link: DependencyHandler
    target: string | undefined
  },
  emit: MatchEmitter,
) {
  const { raw, config, error } = context.load(file, code)

  if (error !== undefined) {
    emit('parse/error', error.offset, { feature: error.feature })

    return
  }

  const locate = jsonLocator(code)

  if (file === 'project.config.json') {
    inspectProjectConfig(raw, locate, context.target, emit)

    return
  }

  if (!config) {
    return
  }

  if (file === 'app.json') {
    context.routes.check(locate, emit)
  }

  if (context.trackUsage) {
    declarations(config, locate, emit)
  }

  linkComponents(config.usingComponents, locate, (script, offset, kind) => {
    context.link(script, offset, kind)

    if (context.components) {
      checkComponent(
        { index: context.components, load: context.load, file },
        script,
        offset,
        emit,
      )
    }
  })
}

/**
 * Emit local component names at their JSON keys, excluding fallback components.
 * @param config - Validated manifest.
 * @param locate - Source offset lookup.
 * @param emit - Rule event dispatcher.
 */
function declarations(
  config: Manifest,
  locate: ReturnType<typeof jsonLocator>,
  emit: MatchEmitter,
) {
  if (config.usingComponents) {
    const placeholders = config.componentPlaceholder
    const used = new Set(
      placeholders !== null && typeof placeholders === 'object'
        ? Object.values(placeholders)
        : [],
    )

    for (const [name, path] of Object.entries(config.usingComponents)) {
      if (path !== 'view' && !path.includes('://') && !used.has(name)) {
        emit(
          'wechat/component-declaration',
          locate(['usingComponents', name], true),
          { feature: name },
        )
      }
    }
  }
}
