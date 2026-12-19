import { defineSharedRule } from '../analyzer'

/**
 * Runtime globals and language features checked against browser or host data.
 */
export const languageRules = {
  'js/global-this': defineSharedRule('js/global-this', {
    meta: {
      name: 'global-this',
      description: 'globalThis',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Use a compatible global object helper or load the globalThis polyfill.',
      mdn: 'javascript.builtins.globalThis',
    },
  }),
  'js/weak-map': defineSharedRule('js/weak-map', {
    meta: {
      name: 'weak-map',
      description: 'WeakMap',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Use an explicit cache with a defined cleanup policy on older engines.',
      mdn: 'javascript.builtins.WeakMap',
    },
  }),
  'js/finalization-registry': defineSharedRule('js/finalization-registry', {
    meta: {
      name: 'finalization-registry',
      description: 'FinalizationRegistry',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Release resources explicitly instead of relying on finalizers.',
      mdn: 'javascript.builtins.FinalizationRegistry',
    },
  }),
  'js/fetch': defineSharedRule('js/fetch', {
    meta: {
      name: 'fetch',
      description: 'fetch',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Use the platform request API or provide a compatible fetch implementation.',
    },
  }),
  'js/navigator': defineSharedRule('js/navigator', {
    meta: {
      name: 'navigator',
      description: 'navigator',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Read device information from the platform API.',
    },
  }),
  'js/local-storage': defineSharedRule('js/local-storage', {
    meta: {
      name: 'local-storage',
      description: 'localStorage',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Use the mini program storage API.',
    },
  }),
  'js/text-decoder': defineSharedRule('js/text-decoder', {
    meta: {
      name: 'text-decoder',
      description: 'TextDecoder',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Check the host decoding API or provide a compatible decoder.',
    },
  }),
  'js/abort-controller': defineSharedRule('js/abort-controller', {
    meta: {
      name: 'abort-controller',
      description: 'AbortController',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Check host support or use the cancellation API of the request task.',
    },
  }),
  'js/top-level-await': defineSharedRule('js/top-level-await', {
    meta: {
      name: 'top-level-await',
      description: 'Top-level await',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Move asynchronous initialization into an async function.',
      mdn: 'javascript.operators.await.top_level',
    },
  }),
  'js/dynamic-import': defineSharedRule('js/dynamic-import', {
    meta: {
      name: 'dynamic-import',
      description: 'Dynamic import()',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Use static imports or transform dynamic imports during compilation.',
      mdn: 'javascript.operators.import',
    },
  }),
  'js/private-methods': defineSharedRule('js/private-methods', {
    meta: {
      name: 'private-methods',
      description: 'Private class methods',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Enable the private method transform in the compiler.',
      mdn: 'javascript.classes.private_class_methods',
    },
  }),
  'js/optional-catch-binding': defineSharedRule('js/optional-catch-binding', {
    meta: {
      name: 'optional-catch-binding',
      description: 'Optional catch binding',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion: 'Declare an error parameter in the catch clause.',
      mdn: 'javascript.statements.try_catch.optional_catch_binding',
    },
  }),
}
