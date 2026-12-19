import type { MatchEmitter, DependencyHandler, RuleId } from '@mp-doctor/types'
import type { Declaration } from 'postcss'
import valueParser from 'postcss-value-parser'
import { propertyRules } from '../../../../internal/css'
import { resource } from './resources'

/**
 * Known CSS functions.
 */
export const RULE_ID_BY_FUNCTION = new Map<string, RuleId>([
  ['var', 'css/custom-properties'],
  ['anchor', 'css/anchor-positioning'],
  ['anchor-size', 'css/anchor-positioning'],
  ['color-mix', 'css/color-mix'],
  ['oklch', 'css/oklch'],
  ['lab', 'css/lab'],
  ['clamp', 'css/clamp'],
])

/**
 * Rules for individual properties.
 */
export const RULE_ID_BY_PROPERTY = new Map<string, RuleId>([
  ...propertyRules,
  ['inset', 'css/inset'],
  ['aspect-ratio', 'css/aspect-ratio'],
  ['backdrop-filter', 'css/backdrop-filter'],
  ['filter', 'css/filter'],
  ['mask', 'css/mask'],
])

/**
 * Viewport height units.
 */
export const RULE_ID_BY_UNIT = new Map<string, RuleId>([
  ['dvh', 'css/dvh'],
  ['lvh', 'css/lvh'],
  ['svh', 'css/svh'],
])

/**
 * Treat only positive support queries for the current property or value as guards.
 * @param decl - Current declaration.
 * @param token - Property name, function name, or unit.
 * @returns Whether an ancestor contains a relevant query.
 */
function supports(decl: Declaration, token: string) {
  let parent = decl.parent

  while (parent) {
    if (
      parent.type === 'atrule' &&
      parent.name === 'supports' &&
      !/\b(?:not|or)\b/i.test(parent.params) &&
      parent.params.includes(token)
    ) {
      return true
    }

    parent = parent.parent?.type === 'document' ? undefined : parent.parent
  }

  return false
}

/**
 * Fallbacks must appear earlier in the same block. Custom properties are validated at computed-value time.
 * @param decl - Current declaration.
 * @param token - Feature that triggered the rule.
 * @returns Whether a recognizable fallback exists.
 */
function fallback(decl: Declaration, token: string) {
  if (supports(decl, token)) {
    return true
  }

  if (decl.prop.startsWith('--')) {
    return false
  }

  let prev = decl.prev()

  while (prev) {
    if (prev.type === 'decl' && previousValue(prev, decl, token)) {
      return true
    }

    prev = prev.prev()
  }

  return false
}

/**
 * Compare the properties and values of the fallback and current declarations.
 * @param prev - Earlier declaration.
 * @param decl - Current declaration.
 * @param token - Feature name.
 * @returns Whether the fallback avoids the feature.
 */
function previousValue(prev: Declaration, decl: Declaration, token: string) {
  if (
    token === 'sticky' &&
    prev.prop === decl.prop &&
    prev.value.toLowerCase() === '-webkit-sticky'
  ) {
    return true
  }

  if (prev.prop === `-webkit-${decl.prop}`) {
    return prev.value === decl.value
  }

  return (
    prev.prop === decl.prop &&
    token !== decl.prop &&
    !prev.value.includes(token) &&
    !/\b(?:var|color-mix|oklch|lab|clamp)\(/i.test(prev.value)
  )
}

/**
 * Check units, functions, and local asset references, ignoring strings and comments.
 * @param decl - CSS declaration.
 * @param emit - Record a finding.
 * @param link - Record a static asset.
 */
export function values(
  decl: Declaration,
  emit: MatchEmitter,
  link: DependencyHandler,
) {
  const start =
    (decl.source?.start?.offset ?? 0) +
    decl.prop.length +
    (decl.raws.between ?? ':').length

  valueParser(decl.value).walk(node => {
    const token = node.value.toLowerCase()
    const offset = start + node.sourceIndex

    if (node.type === 'function') {
      const rule = RULE_ID_BY_FUNCTION.get(token)

      if (rule !== undefined) {
        const specific = [
          'css/custom-properties',
          'css/anchor-positioning',
        ].includes(rule)

        emit(rule, offset, {
          guarded: fallback(decl, token),
          ...(specific && { mdn: `css.types.${token}`, feature: `${token}()` }),
        })
      }

      if (
        node.nodes[0]?.value === 'from' &&
        /^(rgba?|hsla?|oklch|lab|color)$/.test(token)
      ) {
        emit('css/relative-color', offset)
      }

      if (token === 'url') {
        resource(node.nodes[0], start, link)

        return false
      }
    }

    if (node.type === 'word') {
      checkUnit(decl, token, offset, emit)
    }

    return undefined
  })
}

/**
 * Match CSS features by property and value, restricting flex gaps to explicit flex containers.
 * @param decl - CSS declaration.
 * @param emit - Record a finding.
 */
export function declaration(decl: Declaration, emit: MatchEmitter) {
  const offset = decl.source?.start?.offset ?? 0
  const prop = decl.prop.toLowerCase()
  const rule = RULE_ID_BY_PROPERTY.get(prop)

  if (rule !== undefined) {
    emit(rule, offset, {
      guarded: fallback(decl, prop),
      ...(propertyRules.has(prop) && {
        mdn: `css.properties.${prop}`,
        feature: prop,
      }),
    })
  }

  if (prop.startsWith('--')) {
    emit('css/custom-properties', offset, {
      guarded: supports(decl, decl.prop),
    })
  }

  layout(decl, prop, offset, emit)
}

/**
 * Match viewport units only in unquoted CSS values.
 * @param decl - Enclosing declaration.
 * @param token - Parsed word in lowercase.
 * @param offset - Start of the word.
 * @param emit - Diagnostic collector.
 */
function checkUnit(
  decl: Declaration,
  token: string,
  offset: number,
  emit: MatchEmitter,
) {
  const unit = valueParser.unit(token)

  if (unit !== false) {
    const rule = RULE_ID_BY_UNIT.get(unit.unit)

    if (rule !== undefined) {
      emit(rule, offset, { guarded: fallback(decl, unit.unit) })
    }
  }
}

/**
 * Match layout features that depend on a value or a neighboring declaration.
 * @param decl - Current declaration.
 * @param prop - Normalized property name.
 * @param offset - Start of the declaration.
 * @param emit - Diagnostic collector.
 */
function layout(
  decl: Declaration,
  prop: string,
  offset: number,
  emit: MatchEmitter,
) {
  if (prop === 'position' && /^sticky$/i.test(decl.value)) {
    emit('css/position-sticky', offset, { guarded: fallback(decl, 'sticky') })
  }

  if (
    /^grid-template-(columns|rows)$/.test(prop) &&
    /^subgrid(?:\s|\[|$)/i.test(decl.value)
  ) {
    emit('css/subgrid', offset, {
      guarded: fallback(decl, 'subgrid'),
      mdn: `css.properties.${prop}.subgrid`,
    })
  }

  if (prop === 'display' && /^(inline-)?grid$/i.test(decl.value)) {
    emit('css/grid', offset, { guarded: fallback(decl, 'grid') })
  }

  if (/^(?:(row|column)-)?gap$/.test(prop)) {
    const flex = decl.parent?.nodes.some(
      item =>
        item.type === 'decl' &&
        item.prop === 'display' &&
        /^(inline-)?flex$/i.test(item.value),
    )

    if (flex === true) {
      emit('css/flex-gap', offset)
    }
  }
}
