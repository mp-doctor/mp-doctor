import type { RuleId } from '@mp-doctor/types'

/**
 * Global polyfill modules for built-in methods. Exclude core-js-pure, which provides only standalone functions.
 */
export const POLYFILL_BY_RULE_ID = new Map<RuleId, string>([
  ['js/aggregate-error', 'es.aggregate-error'],
  ['js/array-at', 'es.array.at'],
  ['js/array-find-last', 'es.array.find-last'],
  ['js/array-find-last-index', 'es.array.find-last-index'],
  ['js/array-flat', 'es.array.flat'],
  ['js/array-flat-map', 'es.array.flat-map'],
  ['js/array-to-reversed', 'es.array.to-reversed'],
  ['js/array-to-sorted', 'es.array.to-sorted'],
  ['js/array-to-spliced', 'es.array.to-spliced'],
  ['js/array-with', 'es.array.with'],
  ['js/global-this', 'es.global-this'],
  ['js/weak-map', 'es.weak-map'],
  ['js/map-group-by', 'es.map.group-by'],
  ['js/object-from-entries', 'es.object.from-entries'],
  [
    'js/object-get-own-property-descriptors',
    'es.object.get-own-property-descriptors',
  ],
  ['js/object-group-by', 'es.object.group-by'],
  ['js/object-has-own', 'es.object.has-own'],
  ['js/promise-all-settled', 'es.promise.all-settled'],
  ['js/promise-any', 'es.promise.any'],
  ['js/promise-finally', 'es.promise.finally'],
  ['js/promise-try', 'es.promise.try'],
  ['js/promise-with-resolvers', 'es.promise.with-resolvers'],
  ['js/regexp-escape', 'es.regexp.escape'],
  ['js/set-difference', 'es.set.difference.v2'],
  ['js/set-intersection', 'es.set.intersection.v2'],
  ['js/set-union', 'es.set.union.v2'],
  ['js/string-at', 'es.string.at-alternative'],
  ['js/string-is-well-formed', 'es.string.is-well-formed'],
  ['js/string-match-all', 'es.string.match-all'],
  ['js/string-replace-all', 'es.string.replace-all'],
  ['js/string-to-well-formed', 'es.string.to-well-formed'],
  ['js/string-trim-end', 'es.string.trim-end'],
  ['js/string-trim-start', 'es.string.trim-start'],
])
