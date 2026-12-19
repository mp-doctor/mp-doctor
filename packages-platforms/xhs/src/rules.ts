import { createPlatformRules } from '../../_shared/rules'

/**
 * Subscribe to Xiaohongshu events even when a plugin registers these rules under aliases.
 */
const shared = createPlatformRules('xhs', 'Xiaohongshu', 'xhs')

/**
 * Rule names, categories, default severities, and compatibility lookup paths.
 */
export const rules = {
  'xhs/api-version': shared.apiVersion,
  'xhs/component-version': shared.componentVersion,
  'xhs/missing-reference': shared.missingReference,
  'xhs/cross-package': shared.crossPackage,
  'xhs/duplicate-page': shared.duplicatePage,
  'xhs/unregistered-page': shared.unregisteredPage,
  'xhs/invalid-tabbar-route': shared.invalidTabBarRoute,
  'xhs/invalid-tabbar': shared.invalidTabBar,
  'xhs/invalid-component': shared.invalidComponent,
  'xhs/package-size': shared.packageSize,
}
