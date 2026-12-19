import { defineSharedRule } from '../analyzer'
import { languageRules } from './language'

/**
 * MDN lists prototype and static methods directly under the built-in constructor.
 * @param name - Rule identifier without the JavaScript namespace.
 * @param description - Qualified runtime method name.
 * @param suggestion - Fallback for targets that lack the method.
 * @returns A compatibility rule subscribed to the matching traversal event.
 */
function methodRule(name: string, description: string, suggestion: string) {
  return defineSharedRule(`js/${name}`, {
    meta: {
      name,
      description,
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion,
      mdn: `javascript.builtins.${description.replace('.prototype.', '.')}`,
    },
  })
}

/**
 * Rule names, categories, default severities, and compatibility lookup paths.
 */
export const javascriptRules = {
  ...languageRules,
  'js/optional-chaining': defineSharedRule('js/optional-chaining', {
    meta: {
      name: 'optional-chaining',
      description: 'Optional chaining',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Lower the build target so the compiler transforms optional chains.',
      mdn: 'javascript.operators.optional_chaining',
    },
  }),
  'js/nullish-coalescing': defineSharedRule('js/nullish-coalescing', {
    meta: {
      name: 'nullish-coalescing',
      description: 'Nullish coalescing',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Compare the value with null and undefined before applying a fallback.',
      mdn: 'javascript.operators.nullish_coalescing',
    },
  }),
  'js/logical-assignment': defineSharedRule('js/logical-assignment', {
    meta: {
      name: 'logical-assignment',
      description: 'Logical assignment',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Transform logical assignments into conditional assignments.',
      mdn: 'javascript.operators.logical_and_assignment',
    },
  }),
  'js/private-fields': defineSharedRule('js/private-fields', {
    meta: {
      name: 'private-fields',
      description: 'Private class fields',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Enable the class private fields transform in the compiler.',
      mdn: 'javascript.classes.private_class_fields',
    },
  }),
  'js/static-block': defineSharedRule('js/static-block', {
    meta: {
      name: 'static-block',
      description: 'Static initialization blocks',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Move static initialization outside the class.',
      mdn: 'javascript.classes.static.initialization_blocks',
    },
  }),
  'js/no-intl': defineSharedRule('js/no-intl', {
    meta: {
      name: 'no-intl',
      description: 'Intl',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Check whether the host provides Intl or use a formatter with an explicit locale.',
    },
  }),
  'js/no-bigint': defineSharedRule('js/no-bigint', {
    meta: {
      name: 'no-bigint',
      description: 'BigInt',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Store large integers as decimal strings or use a compatible integer library.',
      mdn: 'javascript.builtins.BigInt',
    },
  }),
  'js/weak-ref': defineSharedRule('js/weak-ref', {
    meta: {
      name: 'weak-ref',
      description: 'WeakRef',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Manage the lifetime of referenced objects explicitly.',
      mdn: 'javascript.builtins.WeakRef',
    },
  }),
  'js/aggregate-error': defineSharedRule('js/aggregate-error', {
    meta: {
      name: 'aggregate-error',
      description: 'AggregateError',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Keep a list of individual errors on a standard Error object.',
      mdn: 'javascript.builtins.AggregateError',
    },
  }),
  'js/window': defineSharedRule('js/window', {
    meta: {
      name: 'window',
      description: 'window',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Use the mini program host API for the relevant browser feature.',
    },
  }),
  'js/document': defineSharedRule('js/document', {
    meta: {
      name: 'document',
      description: 'document',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Query elements with the mini program selector API.',
    },
  }),
  'js/text-encoder': defineSharedRule('js/text-encoder', {
    meta: {
      name: 'text-encoder',
      description: 'TextEncoder',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Check the host encoding API or provide a compatible encoder.',
    },
  }),
  'js/url': defineSharedRule('js/url', {
    meta: {
      name: 'url',
      description: 'URL',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Verify host support for URL or use a URL parser.',
    },
  }),
  'js/structured-clone': defineSharedRule('js/structured-clone', {
    meta: {
      name: 'structured-clone',
      description: 'structuredClone',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Check host support or copy the required data fields explicitly.',
    },
  }),
  'js/dayjs-timezone': defineSharedRule('js/dayjs-timezone', {
    meta: {
      name: 'dayjs-timezone',
      description: 'dayjs/plugin/timezone',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Check that the target provides the Intl features used by the Day.js timezone plugin.',
    },
  }),
  'js/array-at': methodRule(
    'array-at',
    'Array.prototype.at',
    'Convert negative indices to offsets from the array length.',
  ),
  'js/array-flat': methodRule(
    'array-flat',
    'Array.prototype.flat',
    'Flatten the array with a loop or include a polyfill.',
  ),
  'js/array-flat-map': methodRule(
    'array-flat-map',
    'Array.prototype.flatMap',
    'Map and concatenate values in a loop.',
  ),
  'js/array-find-last': methodRule(
    'array-find-last',
    'Array.prototype.findLast',
    'Search backward from the end of the array.',
  ),
  'js/array-to-sorted': methodRule(
    'array-to-sorted',
    'Array.prototype.toSorted',
    'Copy the array before sorting it.',
  ),
  'js/array-find-last-index': methodRule(
    'array-find-last-index',
    'Array.prototype.findLastIndex',
    'Search backward and return the index of the first match.',
  ),
  'js/array-to-reversed': methodRule(
    'array-to-reversed',
    'Array.prototype.toReversed',
    'Copy the array before reversing it.',
  ),
  'js/array-to-spliced': methodRule(
    'array-to-spliced',
    'Array.prototype.toSpliced',
    'Call splice on a copy of the array.',
  ),
  'js/array-with': methodRule(
    'array-with',
    'Array.prototype.with',
    'Copy the array and replace the element at the resolved index.',
  ),
  'js/string-at': methodRule(
    'string-at',
    'String.prototype.at',
    'Use charAt after adjusting negative indices by the string length.',
  ),
  'js/string-replace-all': methodRule(
    'string-replace-all',
    'String.prototype.replaceAll',
    'Use a global regular expression or include a polyfill.',
  ),
  'js/string-match-all': methodRule(
    'string-match-all',
    'String.prototype.matchAll',
    'Iterate over matches with a global regular expression.',
  ),
  'js/string-trim-start': methodRule(
    'string-trim-start',
    'String.prototype.trimStart',
    'Remove leading whitespace with a regular expression.',
  ),
  'js/string-trim-end': methodRule(
    'string-trim-end',
    'String.prototype.trimEnd',
    'Remove trailing whitespace with a regular expression.',
  ),
  'js/string-is-well-formed': methodRule(
    'string-is-well-formed',
    'String.prototype.isWellFormed',
    'Use a polyfill to detect lone UTF-16 surrogates.',
  ),
  'js/string-to-well-formed': methodRule(
    'string-to-well-formed',
    'String.prototype.toWellFormed',
    'Use a polyfill to replace lone UTF-16 surrogates.',
  ),
  'js/object-from-entries': methodRule(
    'object-from-entries',
    'Object.fromEntries',
    'Build the object one entry at a time.',
  ),
  'js/object-has-own': methodRule(
    'object-has-own',
    'Object.hasOwn',
    'Use Object.prototype.hasOwnProperty.call on the target object.',
  ),
  'js/object-group-by': methodRule(
    'object-group-by',
    'Object.groupBy',
    'Iterate over the input and group entries by key.',
  ),
  'js/object-get-own-property-descriptors': methodRule(
    'object-get-own-property-descriptors',
    'Object.getOwnPropertyDescriptors',
    'Read the descriptor for each own key with Object.getOwnPropertyDescriptor.',
  ),
  'js/map-group-by': methodRule(
    'map-group-by',
    'Map.groupBy',
    'Iterate over the input and collect groups in a Map.',
  ),
  'js/set-union': methodRule(
    'set-union',
    'Set.prototype.union',
    'Copy the first set and add the keys of the second.',
  ),
  'js/set-intersection': methodRule(
    'set-intersection',
    'Set.prototype.intersection',
    'Collect keys present in both sets.',
  ),
  'js/set-difference': methodRule(
    'set-difference',
    'Set.prototype.difference',
    'Collect keys in the first set that are absent from the second.',
  ),
  'js/promise-all-settled': methodRule(
    'promise-all-settled',
    'Promise.allSettled',
    'Handle fulfillment and rejection for each promise before calling Promise.all.',
  ),
  'js/promise-any': methodRule(
    'promise-any',
    'Promise.any',
    'Include a compatible implementation of Promise.any.',
  ),
  'js/promise-with-resolvers': methodRule(
    'promise-with-resolvers',
    'Promise.withResolvers',
    'Capture the resolve and reject callbacks in a Promise constructor.',
  ),
  'js/promise-finally': methodRule(
    'promise-finally',
    'Promise.prototype.finally',
    'Use a polyfill to preserve the original fulfillment value or rejection after cleanup.',
  ),
  'js/promise-try': methodRule(
    'promise-try',
    'Promise.try',
    'Invoke the callback inside a Promise executor and resolve its result.',
  ),
  'js/regexp-escape': methodRule(
    'regexp-escape',
    'RegExp.escape',
    'Use a compatible polyfill to escape literal text in regular expression patterns.',
  ),
}
