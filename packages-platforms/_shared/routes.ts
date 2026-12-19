import { posix } from 'node:path'
import type {
  MatchEmitter,
  PlatformContext,
  PlatformHooks,
} from '@mp-doctor/types'

/**
 * Navigation methods that open a page in the current Mini Program.
 */
const METHODS = new Set(['navigateTo', 'redirectTo', 'switchTab', 'reLaunch'])

/**
 * A static destination in a host call or a built-in navigator.
 */
export interface Destination {
  /**
   * Script method name or navigator open-type.
   */
  method: string
  /**
   * Literal URL before query and fragment removal.
   */
  url: string
  /**
   * UTF-16 offset of the script literal or template attribute.
   */
  offset: number
}

/**
 * Entry points for script calls and navigator destinations in a single scan.
 */
interface Navigation {
  /**
   * Inspect literal URL options on calls to the platform global.
   */
  hostCall: NonNullable<PlatformHooks['hostCall']>
  /**
   * Validate a static URL relative to its page when possible.
   */
  check: (file: string, destination: Destination, emit: MatchEmitter) => void
}

/**
 * Read the last explicit URL unless a later spread or dynamic key may override it.
 * @param call - Direct invocation of a navigation method.
 * @returns The effective URL expression, if statically identifiable.
 */
function urlOption(call: Parameters<Navigation['hostCall']>[2]) {
  const options = call.arguments[0]

  if (options?.type !== 'ObjectExpression') {
    return undefined
  }

  for (const prop of options.properties.toReversed()) {
    if (prop.type !== 'Property') {
      return undefined
    }

    const { key } = prop

    if (
      key.type !== 'Literal' &&
      (prop.computed || key.type !== 'Identifier')
    ) {
      return undefined
    }

    const name = key.type === 'Identifier' ? key.name : key.value

    if (name === 'url') {
      return prop.value
    }
  }

  return undefined
}

/**
 * Resolve static destinations relative to a known page or the project root.
 * @param file - Referring script or template.
 * @param url - Static navigation URL.
 * @param pages - Registered page paths.
 * @returns The destination without a query or fragment.
 */
function destinationPage(file: string, url: string, pages: Set<string>) {
  const path = url.split(/[?#]/, 1)[0]

  if (path === undefined || path === '' || /^(?:[\w-]+:|\/\/)|\{\{/.test(url)) {
    return undefined
  }

  // Shared scripts and components may run on pages in different directories.
  if (!path.startsWith('/') && !pages.has(file.replace(/\.[^./]+$/, ''))) {
    return undefined
  }

  return path.startsWith('/')
    ? posix.normalize(path).slice(1)
    : posix.join(posix.dirname(file), path)
}

/**
 * Compare static script and navigator destinations against the same page index.
 * @param index - Page and tab bar registrations from app.json.
 * @param context - Build index and optional reference collector.
 * @param namespace - Platform prefix for navigation events.
 * @returns Hooks for host calls and built-in navigator elements.
 */
export function navigation(
  { pages, tabs }: { pages: Set<string>; tabs: Set<string> },
  context: PlatformContext,
  namespace: string,
): Navigation {
  function check(
    file: string,
    { method, url, offset }: Destination,
    emit: MatchEmitter,
  ) {
    const page = destinationPage(file, url, pages)

    if (page === undefined) {
      return
    }

    if (!pages.has(page)) {
      emit(`${namespace}/unregistered-page`, offset, { feature: page })

      return
    }

    if (context.recordReference) {
      const to = `${page}.js`

      context.dependOn?.(to)

      if (context.files.has(to)) {
        context.recordReference({ from: file, to, kind: 'route', offset })
      }
    }

    if (method !== 'reLaunch' && tabs.has(page) !== (method === 'switchTab')) {
      emit(`${namespace}/invalid-tabbar-route`, offset, {
        feature: `${method} cannot open ${page}`,
      })
    }
  }

  const hostCall: Navigation['hostCall'] = (file, method, call, emit) => {
    if (!METHODS.has(method)) {
      return
    }

    const value = urlOption(call)

    if (!value) {
      return
    }

    let url = value.type === 'Literal' ? value.value : undefined

    if (value.type === 'TemplateLiteral' && !value.expressions.length) {
      url = value.quasis[0]?.value.cooked
    }

    if (typeof url === 'string') {
      check(file, { method, url, offset: value.start }, emit)
    }
  }

  return {
    hostCall,
    check,
  }
}

/**
 * Wait for all attributes so target and open-type can follow the URL.
 * @param attributes - Attributes of the built-in navigator.
 * @param offset - Source position of the URL attribute.
 * @param navigate - Check the destination in the current page context.
 * @param douyin - Also accept explicit navigation method names in TTML.
 */
export function navigator(
  attributes: Record<string, string>,
  offset: number,
  navigate: (destination: Destination) => void,
  douyin = false,
) {
  const { target = 'self', 'open-type': method = 'navigate', url } = attributes

  if (
    target === 'self' &&
    url !== undefined &&
    (['navigate', 'redirect', 'switchTab', 'reLaunch'].includes(method) ||
      (douyin && METHODS.has(method)))
  ) {
    navigate({ method, url, offset })
  }
}
