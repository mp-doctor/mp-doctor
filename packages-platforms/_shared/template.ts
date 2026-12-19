import type { DependencyHandler, MatchEmitter } from '@mp-doctor/types'
import { Parser } from 'htmlparser2'
import { navigator, type Destination } from './routes'

/**
 * Static template features and file conventions for a platform.
 */
export interface TemplateOptions {
  /**
   * Rule prefix for the component and reference events.
   */
  namespace: string
  /**
   * Array containing tab bar destinations in app.json.
   */
  tabField: 'list' | 'items'
  /**
   * Template file extension including the leading dot.
   */
  extension: string
  /**
   * Map each native script tag to the attribute containing its local path.
   */
  scriptAttributes: Readonly<Record<string, string>>
  /**
   * Minimum base library versions by tag or button.open-type.value.
   */
  versions: ReadonlyMap<string, string>
}

/**
 * Check built-in tags and static template, script and image dependencies.
 * @param input - Template text, custom tags and the navigation callback for this file.
 * @param options - Platform conventions and built-in component versions.
 * @param emit - Dispatch component requirements at the opening tag.
 * @param link - Resolve local file paths relative to the template.
 */
export function inspectTemplate(
  {
    code,
    custom,
    navigate,
  }: {
    code: string
    custom: Set<string>
    navigate: (destination: Destination) => void
  },
  { namespace, scriptAttributes, versions }: TemplateOptions,
  emit: MatchEmitter,
  link: DependencyHandler,
) {
  let nativeTag = ''
  let urlOffset = 0
  const parser = new Parser(
    {
      onopentagname(tag) {
        nativeTag = custom.has(tag) ? '' : tag
      },
      onattribute(name) {
        const feature = `${nativeTag}.${name.replace(/^(?:bind|catch):?/, 'bind:')}`

        checkVersion(feature)

        if (name === 'url') {
          urlOffset = parser.startIndex
        }
      },
      onopentag(tag, attributes) {
        if (custom.has(tag)) {
          return
        }

        if (tag === 'navigator') {
          navigator(attributes, urlOffset, navigate, namespace === 'douyin')
        }

        const action = `button.open-type.${attributes['open-type']}`
        const feature = tag === 'button' && versions.has(action) ? action : tag

        checkVersion(feature)

        linkResource(
          { tag, attributes },
          scriptAttributes,
          parser.startIndex,
          link,
        )
      },
    },
    { xmlMode: true, decodeEntities: false },
  )

  function checkVersion(feature: string) {
    const minimum = versions.get(feature)

    if (minimum !== undefined) {
      emit(`${namespace}/component-version`, parser.startIndex, {
        feature,
        minimum,
      })
    }
  }

  parser.end(code)
}

/**
 * Resolve local resources using the script attribute declared by the adapter.
 * @param element - Native tag and raw attribute values.
 * @param scriptAttributes - Path attribute for each supported script tag.
 * @param offset - Opening tag position in the template.
 * @param link - Record the static dependency.
 */
function linkResource(
  { tag, attributes }: { tag: string; attributes: Record<string, string> },
  scriptAttributes: TemplateOptions['scriptAttributes'],
  offset: number,
  link: DependencyHandler,
) {
  const scriptPath = Object.hasOwn(scriptAttributes, tag)
    ? scriptAttributes[tag]
    : undefined
  const src = attributes[scriptPath ?? 'src']

  if (src === undefined || src === '' || /^(?:[\w-]+:|\/\/)|\{\{/.test(src)) {
    return
  }

  const path = src.replace(/[?#].*$/, '')

  if (tag === 'image') {
    link(path, offset, 'asset')
  } else if (
    tag === 'include' ||
    tag === 'import' ||
    scriptPath !== undefined
  ) {
    link(path, offset, 'template')
  }
}
