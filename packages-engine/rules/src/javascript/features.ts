import type { RuleId } from '@mp-doctor/types'

/**
 * Match syntax nodes by stable API IDs so rule descriptions and translations do not affect detection.
 */
export const RULE_ID_BY_API = new Map<string, RuleId>([
  ['globalThis', 'js/global-this'],
  ['WeakMap', 'js/weak-map'],
  ['FinalizationRegistry', 'js/finalization-registry'],
  ['fetch', 'js/fetch'],
  ['navigator', 'js/navigator'],
  ['localStorage', 'js/local-storage'],
  ['TextDecoder', 'js/text-decoder'],
  ['AbortController', 'js/abort-controller'],
  ['Intl', 'js/no-intl'],
  ['BigInt', 'js/no-bigint'],
  ['WeakRef', 'js/weak-ref'],
  ['AggregateError', 'js/aggregate-error'],
  ['window', 'js/window'],
  ['document', 'js/document'],
  ['TextEncoder', 'js/text-encoder'],
  ['URL', 'js/url'],
  ['structuredClone', 'js/structured-clone'],
  ['Array.prototype.at', 'js/array-at'],
  ['Array.prototype.flat', 'js/array-flat'],
  ['Array.prototype.flatMap', 'js/array-flat-map'],
  ['Array.prototype.findLast', 'js/array-find-last'],
  ['Array.prototype.toSorted', 'js/array-to-sorted'],
  ['Array.prototype.findLastIndex', 'js/array-find-last-index'],
  ['Array.prototype.toReversed', 'js/array-to-reversed'],
  ['Array.prototype.toSpliced', 'js/array-to-spliced'],
  ['Array.prototype.with', 'js/array-with'],
  ['String.prototype.at', 'js/string-at'],
  ['String.prototype.replaceAll', 'js/string-replace-all'],
  ['String.prototype.matchAll', 'js/string-match-all'],
  ['String.prototype.trimStart', 'js/string-trim-start'],
  ['String.prototype.trimEnd', 'js/string-trim-end'],
  ['String.prototype.isWellFormed', 'js/string-is-well-formed'],
  ['String.prototype.toWellFormed', 'js/string-to-well-formed'],
  ['Object.fromEntries', 'js/object-from-entries'],
  ['Object.hasOwn', 'js/object-has-own'],
  ['Object.groupBy', 'js/object-group-by'],
  [
    'Object.getOwnPropertyDescriptors',
    'js/object-get-own-property-descriptors',
  ],
  ['Map.groupBy', 'js/map-group-by'],
  ['Set.prototype.union', 'js/set-union'],
  ['Set.prototype.intersection', 'js/set-intersection'],
  ['Set.prototype.difference', 'js/set-difference'],
  ['Promise.allSettled', 'js/promise-all-settled'],
  ['Promise.any', 'js/promise-any'],
  ['Promise.prototype.finally', 'js/promise-finally'],
  ['Promise.try', 'js/promise-try'],
  ['RegExp.escape', 'js/regexp-escape'],
  ['Promise.withResolvers', 'js/promise-with-resolvers'],
])

/**
 * Only prototype method checks need to distinguish local module exports from built-in methods.
 */
const PROTOTYPES = [...RULE_ID_BY_API].filter(([name]) =>
  name.includes('.prototype.'),
)

/**
 * Event subscriptions that require the module export index.
 */
export const PROTOTYPE_RULES = PROTOTYPES.map(([, id]) => id)

/**
 * Resolve unknown receivers by method name. Keep Array as the default for
 * ambiguous calls such as items.at(), following registration order.
 */
export const PROTOTYPE_NAMES = new Map<string, string>()

for (const [name] of PROTOTYPES) {
  const key = name.slice(name.lastIndexOf('.') + 1)

  if (!PROTOTYPE_NAMES.has(key)) {
    PROTOTYPE_NAMES.set(key, name)
  }
}

/**
 * Static names used by the module export index.
 */
export const PROTOTYPE_KEYS = new Set(PROTOTYPE_NAMES.keys())

/**
 * Receivers that can match a qualified built-in name, including computed keys.
 */
export const STATIC_RECEIVERS = new Set(
  [...RULE_ID_BY_API.keys()]
    .filter(name => name.includes('.'))
    .map(name => name.slice(0, name.indexOf('.'))),
)

/**
 * Operators reported by the logical assignment rule.
 */
export const LOGICAL_ASSIGNMENTS = new Set(['&&=', '||=', '??='])

/**
 * Global names whose local bindings can change built-in checks. A platform
 * supplies its own host name, and each file supplies its module receivers.
 */
export const GLOBAL_NAMES = new Set([
  'App',
  'Page',
  'Math',
  'RegExp',
  'require',
  ...Array.from(RULE_ID_BY_API.keys(), name => name.replace(/\..*$/, '')),
])
