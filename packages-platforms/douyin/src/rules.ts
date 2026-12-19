import { createPlatformRules } from '../../_shared/rules'

/**
 * Subscribe to Douyin events even when a plugin registers these rules under aliases.
 */
const shared = createPlatformRules('douyin', 'Douyin', 'tt')

/**
 * Rule names, categories, default severities, and compatibility lookup paths.
 */
export const rules = {
  'douyin/api-version': shared.apiVersion,
  'douyin/component-version': shared.componentVersion,
  'douyin/missing-reference': shared.missingReference,
  'douyin/cross-package': shared.crossPackage,
  'douyin/duplicate-page': shared.duplicatePage,
  'douyin/unregistered-page': shared.unregisteredPage,
  'douyin/invalid-tabbar-route': shared.invalidTabBarRoute,
  'douyin/invalid-tabbar': shared.invalidTabBar,
  'douyin/invalid-component': shared.invalidComponent,
  'douyin/package-size': shared.packageSize,
}
