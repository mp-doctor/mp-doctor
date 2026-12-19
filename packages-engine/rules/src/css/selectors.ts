import type { MatchEmitter, RuleId } from '@mp-doctor/types'
import type { Rule } from 'postcss'
import selectorParser from 'postcss-selector-parser'
import { transitionSelectors } from '../../../../internal/css'

/**
 * Pass selector types and locations to the platform.
 */
export type Selector = (type: string, offset: number) => void

/**
 * Functional pseudo-classes.
 */
export const RULE_ID_BY_PSEUDO = new Map<string, RuleId>([
  ...transitionSelectors.map(name => [name, 'css/view-transition'] as const),
  [':has', 'css/has'],
  [':is', 'css/is'],
  [':where', 'css/where'],
])

/**
 * Parse selectors and handle Mini Program custom component restrictions separately.
 * @param rule - Style rule.
 * @param selector - Platform selector check.
 * @param emit - Record a finding.
 */
export function selectors(rule: Rule, selector: Selector, emit: MatchEmitter) {
  const start = rule.source?.start?.offset ?? 0
  const parent = rule.parent

  if (parent?.type === 'rule') {
    emit('css/nesting', start)
  }

  if (parent?.type === 'atrule' && parent.name.endsWith('keyframes')) {
    return
  }

  let root

  try {
    root = selectorParser().astSync(rule.selector)
  } catch (cause) {
    emit('parse/error', start, { feature: String(cause) })

    return
  }

  // Propagate errors from rules and platform hooks to the caller during traversal.
  root.walk(node => {
    const offset = start + node.sourceIndex

    selector(node.type, offset)

    if (node.type === 'pseudo') {
      const name = node.value.toLowerCase()
      const id = RULE_ID_BY_PSEUDO.get(name)

      if (id !== undefined) {
        emit(
          id,
          offset,
          id === 'css/view-transition'
            ? { mdn: `css.selectors.${name.replace(/^:+/, '')}`, feature: name }
            : undefined,
        )
      }
    }
  })
}
