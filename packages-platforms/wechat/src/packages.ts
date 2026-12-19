import type { PlatformContext } from '@mp-doctor/types'
import { createReferenceChecks } from '../../_shared/references'
import type { Manifest } from './manifest'
import { pageIndex } from './pages'

/**
 * File and subpackage index.
 * @param context - Artifact index and optional dependency tracking hooks.
 * @param app - Contents of app.json.
 * @returns Functions for determining package ownership and validating references.
 */
export function indexPackages(context: PlatformContext, app: Manifest) {
  const routes = pageIndex(app, context.files, context.recordReference)

  return {
    ...createReferenceChecks(context, app, 'wechat'),
    routes,
    renderer(file: string, local: Manifest) {
      // Pages inherit the app renderer. Shared components can be used by both engines.
      const base = file.replace(/\.(?:wxml|wxss)$/i, '')
      const renderer =
        local.renderer ?? (routes.pages.has(base) ? app.renderer : undefined)

      return renderer === 'skyline' || renderer === 'webview'
        ? renderer
        : undefined
    },
    customTags(local: Manifest) {
      return new Set([
        ...Object.keys(app.usingComponents ?? {}),
        ...Object.keys(local.usingComponents ?? {}),
      ])
    },
  }
}
