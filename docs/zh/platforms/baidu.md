# 百度智能小程序

在 CLI、Node.js API 或构建插件中选择 `mp-baidu`。默认扫描 `dist/build/mp-baidu`。如需指定其他目录，可传入 CLI 的第一个位置参数或设置 `outDir`。

```sh
pnpm exec mp-doctor --platform mp-baidu --baidu 3.60.2
pnpm exec mp-doctor rules baidu/api-version --platform mp-baidu
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-baidu',
  targets: { baiduBaseLibrary: '3.60.2', ios: '15', chrome: '90' },
  rules: { 'baidu/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## 检查范围

默认预设对 JavaScript、SJS 和 CSS 执行通用检查，并启用以下平台规则。如需单独检查百度平台规则，可使用 `baidu/recommended` 或 `baidu/strict`。

| 规则                                                              | 检查内容                                                                                                        |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [baidu/api-version](../rules/baidu/api-version)                   | 检查全局对象 `swan` 的方法调用。设置 `ignoreGuarded` 可跳过已有保护条件的调用。                                 |
| [baidu/component-version](../rules/baidu/component-version)       | 检查 SWAN 内置组件，跳过全局或局部声明的同名自定义组件。                                                        |
| [baidu/missing-reference](../rules/baidu/missing-reference)       | 检查已注册页面的脚本和模板、组件脚本、本地导入、模板引用、SJS 和图片路径。                                      |
| [baidu/cross-package](../rules/baidu/cross-package)               | 检查静态引用是否符合主包、普通分包和独立分包的引用限制。                                                        |
| [baidu/duplicate-page](../rules/baidu/duplicate-page)             | 检查主包和分包中规范化后重复的页面路径。                                                                        |
| [baidu/invalid-tabbar](../rules/baidu/invalid-tabbar)             | 检查 `tabBar.list` 中的 `pagePath` 和本地图标 `iconPath`、`selectedIconPath`。                                  |
| [baidu/unregistered-page](../rules/baidu/unregistered-page)       | 检查全局 `swan` 导航调用和内置 `navigator` 的静态目标是否已注册。                                               |
| [baidu/invalid-tabbar-route](../rules/baidu/invalid-tabbar-route) | 检查标签栏页面与普通页面的跳转方式。                                                                            |
| [baidu/invalid-component](../rules/baidu/invalid-component)       | 检查本地组件的 `.js`、`.json`、`.swan` 文件及 `"component": true`。                                             |
| [baidu/package-size](../rules/baidu/package-size)                 | 按包汇总参与扫描的文件原始字节数。上限优先使用 `maxBytes`，其次使用 `maxPackageBytes`，两者都省略时只统计体积。 |

扫描器解析 `<import-sjs src="./util.sjs"/>` 和 `<filter src="./util.filter.js"/>` 的静态路径。相对跳转地址按已注册页面所在目录解析，跳过动态地址和外部链接。设置 `reportOptions.includeReferences` 可在 JSON 中导出已解析的静态引用。

## 兼容性数据

扫描器使用随包发布的离线版本表。更新脚本从百度官方文档中提取 `swan` 直接方法和内置组件的最低基础库版本，包括 [login](https://smartprogram.baidu.com/docs/develop/component/login/) 和 [rich-text-input](https://smartprogram.baidu.com/docs/develop/component/formlist_rich-text-input/)。脚本跳过对象属性、参数表以及仅针对特定事件或渲染方式的版本说明。

例如，[`swan.getPerformance()`](https://smartprogram.baidu.com/docs/develop/api/performance/swan-getPerformance/) 要求基础库 `3.850.1`。当 `baiduBaseLibrary` 低于该版本时，兼容性状态为 `unsupported`，达到该版本时为 `supported`。省略目标版本时，已收录功能的状态为 `unknown`。版本表未收录的功能跳过版本检查。

维护者可在仓库根目录运行 `pnpm run update:baidu`，核对 `packages-platforms/baidu/src/data/baidu.json` 的差异，再运行 `pnpm run test packages-platforms/baidu`。如果已有条目缺失或同一功能出现冲突版本，脚本会保留原表并报告错误。
