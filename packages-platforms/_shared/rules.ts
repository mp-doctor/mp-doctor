import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'
import { defineSharedRule } from '@mp-doctor/rules'

/**
 * Apply the same byte budget separately to the main package and every subpackage.
 */
const packageSize = defineRule({
  meta: {
    name: 'package-size',
    description: 'Package size limit exceeded',
    category: 'performance',
    defaultSeverity: 'error',
    suggestion:
      'Remove redundant files or split the package. Set maxBytes to enforce a limit.',
  },
  ...defineRuleOptions({
    maxBytes: {
      type: 'integer',
      minimum: 1,
      example: 2 * 1024 * 1024,
      description:
        'Maximum bytes per package. Falls back to maxPackageBytes. With neither set, only totals are recorded.',
    },
  }),
  create({ options }) {
    return {
      sizeBudget: { scope: 'package', maxBytes: options.maxBytes },
    }
  },
})

/**
 * Bind the common adapter checks to the platform's own events and host global.
 * @param namespace - Prefix used for reference and compatibility events.
 * @param label - Display name of the platform.
 * @param host - Global object providing the canIUse capability probe.
 * @returns Compatibility, page, component, file reference and package budget rules.
 */
export function createPlatformRules(
  namespace: string,
  label: string,
  host: string,
) {
  return {
    apiVersion: defineSharedRule(`${namespace}/api-version`, {
      meta: {
        name: 'api-version',
        description: `${label} API`,
        category: 'compatibility',
        defaultSeverity: 'warn',
        suggestion: `Guard the API call with ${host}.canIUse or provide an implementation for older base libraries.`,
      },
      ...defineRuleOptions({
        ignoreGuarded: {
          type: 'boolean',
          default: false,
          example: true,
          description: 'Skip host API calls that already have a guard.',
        },
      }),
      shouldReport(options, guarded) {
        return !options.ignoreGuarded || !guarded
      },
    }),
    componentVersion: defineSharedRule(`${namespace}/component-version`, {
      meta: {
        name: 'component-version',
        description: `${label} component`,
        category: 'compatibility',
        defaultSeverity: 'warn',
        suggestion:
          'Check the minimum base library version or use another component.',
      },
    }),
    missingReference: defineSharedRule(`${namespace}/missing-reference`, {
      meta: {
        name: 'missing-reference',
        description: 'Missing reference',
        category: 'quality',
        defaultSeverity: 'error',
        suggestion:
          'Check page, component and resource paths against emitted files.',
      },
    }),
    crossPackage: defineSharedRule(`${namespace}/cross-package`, {
      meta: {
        name: 'cross-package',
        description: 'Cross-package reference',
        category: 'quality',
        defaultSeverity: 'error',
        suggestion: 'Move the dependency or change the subpackage boundary.',
      },
    }),
    ...pageRules(namespace),
    packageSize,
  }
}

/**
 * Bind page, routing and component checks to the active adapter.
 * @param namespace - Event prefix of the selected platform.
 * @returns Quality rules for the platform's manifest and navigation hooks.
 */
function pageRules(namespace: string) {
  return {
    duplicatePage: defineSharedRule(`${namespace}/duplicate-page`, {
      meta: {
        name: 'duplicate-page',
        description: 'Duplicate page registration',
        category: 'quality',
        defaultSeverity: 'error',
        suggestion:
          'Register each page only once across the main package and subpackages.',
      },
    }),
    unregisteredPage: defineSharedRule(`${namespace}/unregistered-page`, {
      meta: {
        name: 'unregistered-page',
        description: 'Unregistered page destination',
        category: 'quality',
        defaultSeverity: 'error',
        suggestion:
          'Register the destination in app.json or correct the navigation URL.',
      },
    }),
    invalidTabBarRoute: defineSharedRule(`${namespace}/invalid-tabbar-route`, {
      meta: {
        name: 'invalid-tabbar-route',
        description: 'Invalid tab bar navigation',
        category: 'quality',
        defaultSeverity: 'error',
        suggestion:
          'Use switchTab for tab bar pages and navigateTo or redirectTo for other pages.',
      },
    }),
    invalidTabBar: defineSharedRule(`${namespace}/invalid-tabbar`, {
      meta: {
        name: 'invalid-tabbar',
        description: 'Missing tab bar page or icon',
        category: 'quality',
        defaultSeverity: 'error',
        suggestion: 'Check tab bar page registrations and local icon paths.',
      },
    }),
    invalidComponent: defineSharedRule(`${namespace}/invalid-component`, {
      meta: {
        name: 'invalid-component',
        description: 'Invalid local component declaration',
        category: 'quality',
        defaultSeverity: 'error',
        suggestion:
          'Check the component path, script and template, and set component to true in its JSON file.',
      },
    }),
  }
}
