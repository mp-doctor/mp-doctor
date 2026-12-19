import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'
import { defineSharedRule } from '@mp-doctor/rules'
import { createPlatformRules } from '../../_shared/rules'
import { unusedComponent } from './unused-component'
import { wxsAnalyzer } from './wxs'

/**
 * Subscribe to WeChat events even when a plugin registers these rules under aliases.
 */
const shared = createPlatformRules('wechat', 'WeChat', 'wx')

/**
 * Rule names, categories, default severities, and compatibility lookup paths.
 */
export const rules = {
  'wechat/unused-component': unusedComponent,
  'wechat/api-version': shared.apiVersion,
  'wechat/deprecated-api': defineSharedRule('wechat/deprecated-api', {
    meta: {
      name: 'deprecated-api',
      description: 'Deprecated WeChat API',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Review the linked API documentation and migrate to a supported alternative.',
    },
  }),
  'wechat/component-version': shared.componentVersion,
  'wechat/attribute-version': defineSharedRule('wechat/attribute-version', {
    meta: {
      name: 'attribute-version',
      description: 'WeChat component attribute',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Provide an alternative attribute or value for older base libraries.',
    },
  }),
  'wechat/event-version': defineSharedRule('wechat/event-version', {
    meta: {
      name: 'event-version',
      description: 'WeChat component event',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Choose an alternative interaction if the target lacks this event.',
    },
  }),
  'wechat/wxs-syntax': defineRule({
    meta: {
      name: 'wxs-syntax',
      description: 'Unsupported WXS syntax',
      category: 'compatibility',
      defaultSeverity: 'error',
      suggestion:
        'Use var, ordinary functions, module.exports, getDate and getRegExp, or move the logic to JavaScript.',
    },
    create({ report }) {
      return {
        analyzer: wxsAnalyzer,
        matches: { 'wechat/wxs-syntax': report },
      }
    },
  }),
  'wechat/skyline-style': defineSharedRule('wechat/skyline-style', {
    meta: {
      name: 'skyline-style',
      description: 'Unsupported Skyline style',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Use flex or block layout, and use sticky-header or sticky-section for sticky positioning.',
    },
  }),
  'wechat/unsupported-selector': defineSharedRule(
    'wechat/unsupported-selector',
    {
      meta: {
        name: 'unsupported-selector',
        description: 'Unsupported Skyline selector',
        category: 'compatibility',
        defaultSeverity: 'warn',
        suggestion:
          'Replace universal and attribute selectors with explicit class selectors.',
      },
    },
  ),
  'wechat/renderer': defineSharedRule('wechat/renderer', {
    meta: {
      name: 'renderer',
      description: 'Renderer mismatch',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Compare the page renderer with the renderers supported by the component.',
    },
  }),
  'wechat/project-version': defineSharedRule('wechat/project-version', {
    meta: {
      name: 'project-version',
      description: 'Debug base library version',
      category: 'compatibility',
      defaultSeverity: 'warn',
      suggestion:
        'Align the developer tools base library version with the project target.',
    },
  }),
  'wechat/minification': defineSharedRule('wechat/minification', {
    meta: {
      name: 'minification',
      description: 'DevTools minification settings',
      category: 'quality',
      defaultSeverity: 'warn',
      suggestion:
        'Enable minification in the build tool or WeChat Developer Tools.',
    },
  }),
  'wechat/component-selector': defineSharedRule('wechat/component-selector', {
    meta: {
      name: 'component-selector',
      description: 'Component selector restrictions',
      category: 'quality',
      defaultSeverity: 'warn',
      suggestion: 'Use class selectors in custom component styles.',
    },
  }),
  'wechat/image-mode': defineRule({
    meta: {
      name: 'image-mode',
      description: 'Image scaling may distort the aspect ratio',
      category: 'quality',
      recommended: false,
      defaultSeverity: 'warn',
      suggestion:
        'Use aspectFit to show the whole image, aspectFill to crop it, or widthFix or heightFix to scale one dimension proportionally.',
    },
    ...defineRuleOptions({
      checkScaleToFill: {
        type: 'boolean',
        default: true,
        description: 'Also report explicit mode="scaleToFill" attributes.',
      },
    }),
    create({ options, report }) {
      return {
        matches: {
          'wechat/image-mode'(match, file) {
            if (
              file &&
              /(?:^|\/)(?:node[_-]modules|miniprogram_npm)\//.test(
                file.filename,
              )
            ) {
              return
            }

            if (
              options.checkScaleToFill ||
              match.feature !== 'image.mode=scaleToFill'
            ) {
              report(match)
            }
          },
        },
      }
    },
  }),
  'wechat/no-local-webp': defineRule({
    meta: {
      name: 'no-local-webp',
      description: 'Local WebP image',
      category: 'quality',
      defaultSeverity: 'warn',
      suggestion: 'Provide a local PNG or JPEG alternative.',
    },
    create(context) {
      return {
        asset(file) {
          if (/\.webp$/i.test(file.filename)) {
            context.report({ offset: 0 })
          }
        },
      }
    },
  }),
  'wechat/unregistered-page': shared.unregisteredPage,
  'wechat/invalid-tabbar-route': shared.invalidTabBarRoute,
  'wechat/duplicate-page': shared.duplicatePage,
  'wechat/invalid-entry-page': defineSharedRule('wechat/invalid-entry-page', {
    meta: {
      name: 'invalid-entry-page',
      description: 'Unregistered entry page',
      category: 'quality',
      defaultSeverity: 'error',
      suggestion: 'Set entryPagePath to a registered page in app.json.',
    },
  }),
  'wechat/invalid-tabbar': shared.invalidTabBar,
  'wechat/invalid-preload-rule': defineSharedRule(
    'wechat/invalid-preload-rule',
    {
      meta: {
        name: 'invalid-preload-rule',
        description: 'Unknown preload page or package',
        category: 'quality',
        defaultSeverity: 'error',
        suggestion:
          'Check the trigger page and the package roots or names in preloadRule.',
      },
    },
  ),
  'wechat/invalid-component': shared.invalidComponent,
  'wechat/missing-reference': shared.missingReference,
  'wechat/cross-package': shared.crossPackage,
  'wechat/package-size': shared.packageSize,
  'wechat/main-package-size': defineRule({
    meta: {
      name: 'main-package-size',
      description: 'Size limit exceeded for the main package',
      category: 'performance',
      defaultSeverity: 'error',
      suggestion:
        'Reduce the selected bytes in the main package or adjust its budget.',
    },
    ...defineRuleOptions({
      maxBytes: {
        type: 'integer',
        minimum: 1,
        example: 1800 * 1024,
        description:
          'Maximum bytes for the main package. Omit to disable this limit.',
      },
    }),
    create({ options }) {
      return {
        sizeBudget: { scope: 'main', maxBytes: options.maxBytes },
      }
    },
  }),
  'wechat/total-package-size': defineRule({
    meta: {
      name: 'total-package-size',
      description: 'Size limit exceeded for the entire build',
      category: 'performance',
      defaultSeverity: 'error',
      suggestion:
        'Reduce the selected bytes in the entire build or adjust its budget.',
    },
    ...defineRuleOptions({
      maxBytes: {
        type: 'integer',
        minimum: 1,
        example: 15 * 1024 * 1024,
        description:
          'Maximum bytes for the entire build. Omit to disable this limit.',
      },
    }),
    create({ options }) {
      return {
        sizeBudget: { scope: 'total', maxBytes: options.maxBytes },
      }
    },
  }),
}
