import type { MatchEmitter, DependencyHandler } from '@mp-doctor/types'
import { Parser } from 'htmlparser2'
import { navigator, type Destination } from '../../_shared/routes'
import data from './data/wxml.json'
import { inlineWxs } from './wxs'

/**
 * Components, attributes, static values, and events with minimum versions in the WeChat documentation.
 */
const MINIMUM_VERSION_BY_FEATURE = new Map(Object.entries(data.versions))

/**
 * Components for which the documentation lists only one renderer.
 */
const RENDERER_BY_COMPONENT = new Map(Object.entries(data.renderers))

/**
 * Component versions and renderer support come from the same official documentation.
 * @param name - Built-in component tag name.
 * @returns Link to the component documentation.
 */
function documentation(name: string) {
  return `https://developers.weixin.qq.com/miniprogram/dev/component/${name}.html`
}

/**
 * Check component restrictions only for pages with an explicit renderer.
 * @param name - Tag name.
 * @param offset - Start offset of the tag.
 * @param renderer - Effective renderer for the page.
 * @param emit - Record a diagnostic.
 */
function component(
  name: string,
  offset: number,
  renderer: string | undefined,
  emit: MatchEmitter,
) {
  const minimum = MINIMUM_VERSION_BY_FEATURE.get(name)
  const required = RENDERER_BY_COMPONENT.get(name)
  const url = documentation(name)

  if (minimum !== undefined) {
    emit('wechat/component-version', offset, { feature: name, minimum, url })
  }

  if (
    required !== undefined &&
    renderer !== undefined &&
    renderer !== required
  ) {
    emit('wechat/renderer', offset, {
      feature: `${name} requires ${required} but the page uses ${renderer}`,
      url,
    })
  }
}

/**
 * Normalize event binding prefixes and prefer the version requirement for a specific enum value.
 * @param tag - Built-in component name.
 * @param attr - WXML attribute and its source position.
 * @param emit - Record a diagnostic.
 */
function attribute(
  tag: string,
  attr: { name: string; value: string; offset: number },
  emit: MatchEmitter,
) {
  const name = attr.name.replace(
    /^(?:(?:capture-)?(?:bind|catch)|mut-bind):?/,
    'bind:',
  )

  if (tag === 'image' && attr.name === 'mode') {
    imageMode(attr.value, attr.offset, emit)
  }

  const key = `${tag}.${name}`
  const valueKey = `${key}=${attr.value}`
  const feature = MINIMUM_VERSION_BY_FEATURE.has(valueKey) ? valueKey : key
  const minimum = MINIMUM_VERSION_BY_FEATURE.get(feature)

  if (minimum !== undefined) {
    const rule = name.startsWith('bind:')
      ? 'wechat/event-version'
      : 'wechat/attribute-version'

    emit(rule, attr.offset, { feature, minimum, url: documentation(tag) })
  }
}

/**
 * Point to the mode attribute when present and to the opening tag when omitted.
 * @param value - Raw mode value, or undefined for an omitted attribute.
 * @param offset - Start of the attribute or the image tag.
 * @param emit - Template event dispatcher.
 */
function imageMode(
  value: string | undefined,
  offset: number,
  emit: MatchEmitter,
) {
  const mode = value?.trim() ?? ''

  if (mode === '' || mode === 'scaleToFill') {
    emit('wechat/image-mode', offset, {
      feature: mode === '' ? 'image.mode' : 'image.mode=scaleToFill',
      url: documentation('image'),
    })
  }
}

/**
 * Read raw script text because comparisons and strings may look like XML tags.
 * @param code - Original WXML.
 * @param end - Closing angle bracket of the opening tag.
 * @param enabled - Whether to analyze embedded WXS syntax.
 * @param emit - Template event dispatcher.
 * @returns Offset up to which tag callbacks belong to the script body.
 */
function moduleBody(
  code: string,
  end: number,
  enabled: boolean,
  emit: MatchEmitter,
) {
  if (code[end - 1] === '/') {
    return end
  }

  const start = end + 1
  const close = /<\/wxs\s*>/g

  close.lastIndex = start
  const offset = close.exec(code)?.index ?? code.length

  if (enabled) {
    inlineWxs(code.slice(start, offset), start, emit)
  }

  return offset
}

/**
 * Resolve static resources and inspect built-in component features, tracking each attribute's position separately.
 * @param code - Template contents.
 * @param link - Check static references and subpackage boundaries.
 * @param emit - Record a diagnostic.
 * @param context - Custom tags, renderer, component usage tracking, WXS and navigation checks.
 */
export function template(
  code: string,
  link: DependencyHandler,
  emit: MatchEmitter,
  context: {
    wxs: boolean
    custom: Set<string>
    trackUsage: boolean
    renderer: string | undefined
    navigate: (destination: Destination) => void
  },
) {
  let moduleEnd = 0
  let tag = ''
  let urlOffset = 0
  const parser = new Parser(
    {
      onopentagname(name) {
        if (context.trackUsage && parser.startIndex >= moduleEnd) {
          emit('wechat/component-use', parser.startIndex, { feature: name })
        }

        tag =
          parser.startIndex < moduleEnd || context.custom.has(name) ? '' : name

        if (tag) {
          component(tag, parser.startIndex, context.renderer, emit)
        }
      },
      onattribute(name, value) {
        if (
          context.trackUsage &&
          parser.startIndex >= moduleEnd &&
          name.startsWith('generic:')
        ) {
          emit('wechat/component-use', parser.startIndex, { feature: value })
        }

        if (tag === 'navigator' && name === 'url') {
          urlOffset = parser.startIndex
        }

        if (tag) {
          attribute(tag, { name, value, offset: parser.startIndex }, emit)
        }
      },
      onopentag(_, attributes) {
        if (tag === 'navigator') {
          navigator(attributes, urlOffset, context.navigate)
        } else if (tag === 'image' && attributes['mode'] === undefined) {
          imageMode(undefined, parser.startIndex, emit)
        }

        const src = attributes['src']

        if (tag === 'wxs' && src === undefined) {
          moduleEnd = moduleBody(code, parser.endIndex, context.wxs, emit)
        }

        resource(tag, src, parser.startIndex, link)
      },
    },
    { xmlMode: true, decodeEntities: false },
  )

  parser.end(code)
}

/**
 * Resolve local template imports and image paths without query strings or fragments.
 * @param tag - Built-in tag outside inline WXS.
 * @param src - Optional source attribute.
 * @param offset - Start of the opening tag.
 * @param link - Static dependency collector.
 */
function resource(
  tag: string,
  src: string | undefined,
  offset: number,
  link: DependencyHandler,
) {
  if (
    src !== undefined &&
    ['include', 'import', 'wxs', 'image', 'cover-image'].includes(tag) &&
    !/^(?:[\w-]+:|\/\/)|\{\{/.test(src)
  ) {
    link(
      src.split(/[?#]/)[0] ?? src,
      offset,
      tag === 'image' || tag === 'cover-image' ? 'asset' : 'template',
    )
  }
}
