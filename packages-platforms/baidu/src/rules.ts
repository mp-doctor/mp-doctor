import { createPlatformRules } from '../../_shared/rules'

/**
 * Subscribe to Baidu events even when a plugin registers these rules under aliases.
 */
const shared = createPlatformRules('baidu', 'Baidu', 'swan')

/**
 * Rule names, categories, default severities, and compatibility lookup paths.
 */
export const rules = {
  'baidu/api-version': shared.apiVersion,
  'baidu/component-version': shared.componentVersion,
  'baidu/missing-reference': shared.missingReference,
  'baidu/cross-package': shared.crossPackage,
  'baidu/duplicate-page': shared.duplicatePage,
  'baidu/unregistered-page': shared.unregisteredPage,
  'baidu/invalid-tabbar-route': shared.invalidTabBarRoute,
  'baidu/invalid-tabbar': shared.invalidTabBar,
  'baidu/invalid-component': shared.invalidComponent,
  'baidu/package-size': shared.packageSize,
}
