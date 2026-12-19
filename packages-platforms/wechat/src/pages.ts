import type { MatchEmitter, PlatformContext } from '@mp-doctor/types'
import type { JSONPath } from 'jsonc-parser'
import * as v from 'valibot'
import { literalRecord } from '../../../internal/validation'
import type { jsonLocator } from '../../_shared/json'
import {
  checkRegistrations,
  registrations,
  pageFields as common,
} from '../../_shared/pages'
import { checkTabs, type PageContext } from '../../_shared/tabs'

/**
 * Page declarations and navigation settings specific to app.json.
 */
export const pageFields = {
  ...common,
  entryPagePath: v.optional(v.string()),
  tabBar: v.optional(
    v.object({
      list: v.array(
        v.object({
          pagePath: v.string(),
          iconPath: v.optional(v.string()),
          selectedIconPath: v.optional(v.string()),
        }),
      ),
    }),
  ),
  preloadRule: v.optional(
    literalRecord(v.object({ packages: v.array(v.string()) })),
  ),
}

/**
 * Validated navigation settings used by both configuration and route checks.
 */
type Pages = v.InferOutput<v.ObjectSchema<typeof pageFields, undefined>>

/**
 * Index pages once for renderer selection, navigation, and manifest validation.
 * @param app - Validated app configuration.
 * @param files - All emitted files, including excluded assets.
 * @param recordReference - Collect resolved declarations when requested.
 * @returns Registered pages, tab bar destinations, and the app.json check.
 */
export function pageIndex(
  app: Pages,
  files: Set<string>,
  recordReference?: PlatformContext['recordReference'],
) {
  const entries = registrations(app)
  const pages = new Set(entries.map(entry => entry.page))
  const tabs = new Set(app.tabBar?.list.map(item => item.pagePath))

  function check(locate: ReturnType<typeof jsonLocator>, emit: MatchEmitter) {
    const context = { pages, files, locate, emit, recordReference }

    checkRegistrations(entries, context, '.wxml', 'wechat')

    if (app.entryPagePath !== undefined && !pages.has(app.entryPagePath)) {
      emit('wechat/invalid-entry-page', locate(['entryPagePath']), {
        feature: app.entryPagePath,
      })
    }

    if (recordReference) {
      recordRoutes(app, context)
    }

    checkTabs(app.tabBar?.list ?? [], context, 'wechat', 'list')

    if (app.preloadRule) {
      checkPreload(app, app.preloadRule, context)
    }
  }

  return {
    pages,
    tabs,
    check,
  }
}

/**
 * Keep secondary uses of registered pages distinct from their declarations.
 * @param app - Validated entry page, tab bar and preload settings.
 * @param context - File index, source positions and reference collector.
 */
function recordRoutes(
  app: Pages,
  { files, pages, locate, recordReference }: PageContext,
) {
  function route(page: string, path: JSONPath, key = false) {
    const to = `${page}.js`

    if (pages.has(page) && files.has(to)) {
      recordReference?.({
        from: 'app.json',
        to,
        kind: 'route',
        offset: locate(path, key),
      })
    }
  }

  if (app.entryPagePath !== undefined) {
    route(app.entryPagePath, ['entryPagePath'])
  }

  for (const [index, item] of (app.tabBar?.list ?? []).entries()) {
    route(item.pagePath, ['tabBar', 'list', index, 'pagePath'])
  }

  for (const page of Object.keys(app.preloadRule ?? {})) {
    route(page, ['preloadRule', page], true)
  }
}

/**
 * Match preload triggers against registered pages and targets against package names or roots.
 * @param app - App configuration declaring subpackages.
 * @param rules - Preload settings keyed by trigger page.
 * @param context - Page lookup and diagnostics.
 */
function checkPreload(
  app: Pages,
  rules: NonNullable<Pages['preloadRule']>,
  { pages, locate, emit }: PageContext,
) {
  const packages = new Set(['__APP__'])

  for (const item of app.subPackages ?? app.subpackages ?? []) {
    packages.add(item.root.replace(/\/$/, ''))

    if (item.name !== undefined) {
      packages.add(item.name)
    }
  }

  for (const [page, rule] of Object.entries(rules)) {
    const path = ['preloadRule', page]

    if (!pages.has(page)) {
      emit('wechat/invalid-preload-rule', locate(path, true), {
        feature: page,
      })
    }

    for (const [index, name] of rule.packages.entries()) {
      if (!packages.has(name.replace(/\/$/, ''))) {
        emit(
          'wechat/invalid-preload-rule',
          locate([...path, 'packages', index]),
          { feature: name },
        )
      }
    }
  }
}
