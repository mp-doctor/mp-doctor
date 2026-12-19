import { posix } from 'node:path'
import type { MatchEmitter, PlatformContext } from '@mp-doctor/types'
import type { jsonLocator } from './json'

/**
 * Validated tab bar fields across the supported manifest formats.
 */
type TabItem = { pagePath: string } & Partial<
  Record<
    'icon' | 'activeIcon' | 'iconPath' | 'selectedIconPath',
    string | undefined
  >
>

/**
 * Manifest checks share the registered page set and report against the original JSON.
 */
export interface PageContext {
  /**
   * All registered main and subpackage pages.
   */
  pages: Set<string>
  /**
   * Available destinations, including excluded files.
   */
  files: Set<string>
  /**
   * Look up an app.json key or value by path.
   */
  locate: ReturnType<typeof jsonLocator>
  /**
   * Send findings for app.json to the active rules.
   */
  emit: MatchEmitter
  /**
   * Collect declarations with resolved build targets.
   */
  recordReference: PlatformContext['recordReference']
}

/**
 * Resolve only local icon paths in the build directory.
 * @param icon - Optional tab bar icon path.
 * @returns Normalized build-relative path, if local.
 */
function iconPath(icon: string | undefined) {
  return icon !== undefined && icon !== '' && !/^(?:[\w-]+:|\/\/)/.test(icon)
    ? posix.normalize(icon.replace(/^\//, ''))
    : undefined
}

/**
 * Validate registered destinations and local icons in the emitted file index.
 * @param entries - Tab destinations from the platform manifest.
 * @param context - Page lookup and diagnostics.
 * @param namespace - Platform prefix for diagnostic events.
 * @param field - Platform-specific tab array and icon convention.
 */
export function checkTabs(
  entries: readonly TabItem[],
  { files, pages, locate, emit, recordReference }: PageContext,
  namespace: string,
  field: 'list' | 'items',
) {
  const icons =
    field === 'items'
      ? (['icon', 'activeIcon'] as const)
      : (['iconPath', 'selectedIconPath'] as const)

  for (const [index, item] of entries.entries()) {
    const path = ['tabBar', field, index]

    if (!pages.has(item.pagePath)) {
      emit(`${namespace}/invalid-tabbar`, locate([...path, 'pagePath']), {
        feature: item.pagePath,
      })
    }

    for (const key of icons) {
      const icon = item[key]
      const to = iconPath(icon)

      if (to === undefined) {
        continue
      }

      if (files.has(to)) {
        recordReference?.({
          from: 'app.json',
          to,
          kind: 'asset',
          offset: locate([...path, key]),
        })
      } else {
        emit(`${namespace}/invalid-tabbar`, locate([...path, key]), {
          feature: icon ?? to,
        })
      }
    }
  }
}
