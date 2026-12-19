import { createPlatformRules } from '../../_shared/rules'

/**
 * Subscribe to Alipay events even when a plugin registers these rules under aliases.
 */
const shared = createPlatformRules('alipay', 'Alipay', 'my')

/**
 * Rule names, categories, default severities, and compatibility lookup paths.
 */
export const rules = {
  'alipay/api-version': shared.apiVersion,
  'alipay/component-version': shared.componentVersion,
  'alipay/missing-reference': shared.missingReference,
  'alipay/cross-package': shared.crossPackage,
  'alipay/duplicate-page': shared.duplicatePage,
  'alipay/unregistered-page': shared.unregisteredPage,
  'alipay/invalid-tabbar-route': shared.invalidTabBarRoute,
  'alipay/invalid-tabbar': shared.invalidTabBar,
  'alipay/invalid-component': shared.invalidComponent,
  'alipay/package-size': shared.packageSize,
}
