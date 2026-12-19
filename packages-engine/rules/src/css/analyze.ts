import type {
  MatchEmitter,
  DependencyHandler,
  PlatformHooks,
  RuleId,
} from '@mp-doctor/types'
import type { Root, AtRule } from 'postcss'
import {
  RULE_ID_BY_FUNCTION,
  RULE_ID_BY_PROPERTY,
  RULE_ID_BY_UNIT,
  values,
  declaration,
} from './declarations'
import { importResource } from './resources'
import { RULE_ID_BY_PSEUDO, selectors } from './selectors'
import type { Selector } from './selectors'

/**
 * Check cascade layers, container queries, and stylesheet dependencies requested by the platform.
 * @param node - Current style rule.
 * @param emit - Event dispatcher for the current file.
 * @param link - Platform check for static dependencies. Omit to skip import path parsing.
 */
function atRule(node: AtRule, emit: MatchEmitter, link?: DependencyHandler) {
  const offset = node.source?.start?.offset ?? 0

  const name = node.name.toLowerCase()

  if (link && name === 'import') {
    importResource(node, link)
  }

  if (['view-transition', 'position-try'].includes(name)) {
    emit(
      name === 'position-try'
        ? 'css/anchor-positioning'
        : 'css/view-transition',
      offset,
      {
        mdn: `css.at-rules.${name}`,
        feature: `@${name}`,
      },
    )
  }

  if (name === 'layer' || name === 'container') {
    emit(`css/${name}`, offset)
  }
}

/**
 * Select stylesheet traversals by subscription and preserve the order of diagnostics for declarations, selectors, and at-rules.
 * @param events - Events subscribed to for this scan. Omit to check all stylesheet features.
 * @param hooks - Asset reference and selector checks enabled by the platform.
 * @param references - Collect style and asset references even without diagnostics.
 * @returns A stylesheet analyzer that uses the shared PostCSS syntax tree.
 */
export function createStyleAnalyzer(
  events?: ReadonlySet<string>,
  hooks?: PlatformHooks,
  references = false,
) {
  const listens = (...ids: RuleId[]) =>
    !events || ids.some(id => events.has(id))
  const links = references || !events || !!hooks?.check
  const checkValues =
    links ||
    listens(
      ...RULE_ID_BY_FUNCTION.values(),
      ...RULE_ID_BY_UNIT.values(),
      'css/relative-color',
    )
  const checkProps = listens(
    ...RULE_ID_BY_PROPERTY.values(),
    'css/custom-properties',
    'css/position-sticky',
    'css/subgrid',
    'css/grid',
    'css/flex-gap',
  )
  const checkSelectors =
    !!hooks?.selector ||
    listens(...RULE_ID_BY_PSEUDO.values(), 'css/nesting', 'parse/error')
  const checkAtRules =
    links ||
    listens(
      'css/layer',
      'css/container',
      'css/view-transition',
      'css/anchor-positioning',
    )

  return (
    root: Root,
    selector: Selector,
    emit: MatchEmitter,
    link: DependencyHandler,
  ) => {
    if (checkProps || checkValues) {
      root.walkDecls(decl => {
        if (checkProps) {
          declaration(decl, emit)
        }

        if (checkValues) {
          values(decl, emit, link)
        }
      })
    }

    if (checkSelectors) {
      root.walkRules(rule => selectors(rule, selector, emit))
    }

    if (checkAtRules) {
      root.walkAtRules(node => atRule(node, emit, links ? link : undefined))
    }
  }
}

/**
 * Analyze a stylesheet.
 * @param root - Shared stylesheet syntax tree.
 * @param selector - Platform selector check.
 * @param emit - Record a finding.
 * @param link - Record static assets and stylesheet imports.
 * @example
 * ```typescript
 * import { styles } from '@mp-doctor/rules/analyzers'
 * import { parse } from 'postcss'
 * styles(parse('.card { display: grid }'), () => {}, console.log, console.log)
 * ```
 */
export const styles = createStyleAnalyzer()
