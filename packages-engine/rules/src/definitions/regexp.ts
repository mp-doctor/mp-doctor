import { defineSharedRule } from '../analyzer'

/**
 * Compatibility rules for regular expression syntax and flags and their MDN data paths.
 */
export const regexp = {
  'regexp/inline-modifiers': defineSharedRule('regexp/inline-modifiers', {
    meta: {
      name: 'inline-modifiers',
      description: 'Inline regular expression modifiers',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Transform modifier groups at build time.',
      mdn: 'javascript.regular_expressions.modifier',
    },
  }),
  'regexp/unicode-property-escapes': defineSharedRule(
    'regexp/unicode-property-escapes',
    {
      meta: {
        name: 'unicode-property-escapes',
        description: 'Unicode property escapes',
        category: 'compatibility',
        defaultSeverity: 'warn',
        suggestion: 'Expand Unicode character classes at build time.',
        mdn: 'javascript.regular_expressions.unicode_character_class_escape',
      },
    },
  ),
  'regexp/lookbehind': defineSharedRule('regexp/lookbehind', {
    meta: {
      name: 'lookbehind',
      description: 'Lookbehind assertions',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Capture the preceding text and adjust the match boundaries.',
      mdn: 'javascript.regular_expressions.lookbehind_assertion',
    },
  }),
  'regexp/named-group': defineSharedRule('regexp/named-group', {
    meta: {
      name: 'named-group',
      description: 'Named capturing groups',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Use numbered capture groups.',
      mdn: 'javascript.regular_expressions.named_capturing_group',
    },
  }),
  'regexp/dot-all': defineSharedRule('regexp/dot-all', {
    meta: {
      name: 'dot-all',
      description: 'RegExp s flag',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Replace dot-all matching with a character class that includes line breaks.',
      mdn: 'javascript.builtins.RegExp.dotAll',
    },
  }),
  'regexp/indices': defineSharedRule('regexp/indices', {
    meta: {
      name: 'indices',
      description: 'RegExp d flag',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Avoid depending on match indices from the d flag.',
      mdn: 'javascript.builtins.RegExp.hasIndices',
    },
  }),
  'regexp/unicode-sets': defineSharedRule('regexp/unicode-sets', {
    meta: {
      name: 'unicode-sets',
      description: 'RegExp v flag',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Transform Unicode set operations during compilation.',
      mdn: 'javascript.builtins.RegExp.unicodeSets',
    },
  }),
}
