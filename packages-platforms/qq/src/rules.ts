import { createPlatformRules } from '../../_shared/rules'

/**
 * Subscribe to QQ events even when a plugin registers these rules under aliases.
 */
const shared = createPlatformRules('qq', 'QQ', 'qq')

/**
 * Rule names, categories, default severities, and compatibility lookup paths.
 */
export const rules = {
  'qq/api-version': shared.apiVersion,
  'qq/component-version': shared.componentVersion,
  'qq/missing-reference': shared.missingReference,
  'qq/cross-package': shared.crossPackage,
  'qq/duplicate-page': shared.duplicatePage,
  'qq/unregistered-page': shared.unregisteredPage,
  'qq/invalid-tabbar-route': shared.invalidTabBarRoute,
  'qq/invalid-tabbar': shared.invalidTabBar,
  'qq/invalid-component': shared.invalidComponent,
  'qq/package-size': shared.packageSize,
}
