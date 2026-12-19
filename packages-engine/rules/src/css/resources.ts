import type { DependencyHandler } from '@mp-doctor/types'
import type { AtRule } from 'postcss'
import valueParser from 'postcss-value-parser'

/**
 * Read static URLs or quoted import paths, skipping URLs with schemes, fragment references, and dynamic expressions.
 * @param node - Contents of url() or an import argument.
 * @param start - Start offset of the value in the file.
 * @param link - Record asset and stylesheet dependencies.
 * @param kind - Distinguish imported stylesheets from assets embedded in values.
 */
export function resource(
  node: valueParser.Node | undefined,
  start: number,
  link: DependencyHandler,
  kind: 'style' | 'asset' = 'asset',
) {
  if (!node || (node.type !== 'string' && node.type !== 'word')) {
    return
  }

  const path = node.value.split(/[?#]/)[0]

  if (
    path !== undefined &&
    path !== '' &&
    !/^(?:[\w-]+:|\/\/)|[{}()\\]/.test(path)
  ) {
    link(path, start + node.sourceIndex, kind)
  }
}

/**
 * Parse a quoted path or url() expression in an @import rule.
 * @param node - Import statement.
 * @param link - Check a static reference.
 */
export function importResource(node: AtRule, link: DependencyHandler) {
  const first = valueParser(node.params).nodes[0]
  const start =
    (node.source?.start?.offset ?? 0) +
    node.name.length +
    1 +
    (node.raws.afterName ?? ' ').length

  resource(
    first?.type === 'function' && first.value.toLowerCase() === 'url'
      ? first.nodes[0]
      : first,
    start,
    link,
    'style',
  )
}
