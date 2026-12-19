# QQ 小程序

在 CLI、Node.js API 或构建插件中选择 `mp-qq`。默认扫描 `dist/build/mp-qq`。如需指定其他目录，可传入 CLI 的第一个位置参数或设置 `outDir`。

```sh
pnpm exec mp-doctor --platform mp-qq --qq 1.14.0
pnpm exec mp-doctor rules qq/api-version --platform mp-qq
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-qq',
  targets: { qqBaseLibrary: '1.14.0', ios: '15', chrome: '90' },
  rules: { 'qq/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## 检查范围

默认预设对 JavaScript、QS、CSS 和 QSS 执行通用检查，并启用以下平台规则。如需单独检查 QQ 平台规则，可使用 `qq/recommended` 或 `qq/strict`。

| 规则                                                        | 检查内容                                                                                                        |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [qq/api-version](../rules/qq/api-version)                   | 检查全局对象 `qq` 的方法调用。设置 `ignoreGuarded` 可跳过已有保护条件的调用。                                   |
| [qq/component-version](../rules/qq/component-version)       | 检查 QML 内置组件和按钮的静态 `open-type` 值，跳过全局或局部声明的同名自定义组件。                              |
| [qq/missing-reference](../rules/qq/missing-reference)       | 检查已注册页面的脚本和模板、组件脚本、本地导入、模板引用、QS 和图片路径。                                       |
| [qq/cross-package](../rules/qq/cross-package)               | 检查静态引用是否符合主包、普通分包和独立分包的引用限制。                                                        |
| [qq/duplicate-page](../rules/qq/duplicate-page)             | 检查主包和分包中规范化后重复的页面路径。                                                                        |
| [qq/invalid-tabbar](../rules/qq/invalid-tabbar)             | 检查 `tabBar.list` 中的 `pagePath` 和本地图标 `iconPath`、`selectedIconPath`。                                  |
| [qq/unregistered-page](../rules/qq/unregistered-page)       | 检查全局 `qq` 导航调用和内置 `navigator` 的静态目标是否已注册。                                                 |
| [qq/invalid-tabbar-route](../rules/qq/invalid-tabbar-route) | 检查标签栏页面与普通页面的跳转方式。                                                                            |
| [qq/invalid-component](../rules/qq/invalid-component)       | 检查本地组件的 `.js`、`.json`、`.qml` 文件及 `"component": true`。                                              |
| [qq/package-size](../rules/qq/package-size)                 | 按包汇总参与扫描的文件原始字节数。上限优先使用 `maxBytes`，其次使用 `maxPackageBytes`，两者都省略时只统计体积。 |

扫描器解析 `<qs src="./util.qs"/>` 的静态路径。相对跳转地址按已注册页面所在目录解析，跳过动态地址和外部链接。设置 `reportOptions.includeReferences` 可在 JSON 中导出已解析的静态引用。

## 兼容性数据

扫描器使用随包发布的离线版本表。更新脚本从 QQ 官方 [API 文档](https://q.qq.com/wiki/develop/miniprogram/API/)和[组件文档](https://q.qq.com/wiki/develop/miniprogram/component/)提取直接方法、内置组件以及 [button 的 open-type 操作](https://q.qq.com/wiki/develop/miniprogram/component/form/button.html)的最低基础库版本。脚本跳过参数表、停止维护的版本说明和按操作系统区分的要求。

例如，[`qq.getPerformance()`](https://q.qq.com/wiki/develop/miniprogram/API/basic/performance.html) 要求基础库 `1.48.0`。当 `qqBaseLibrary` 低于该版本时，兼容性状态为 `unsupported`，达到该版本时为 `supported`。省略目标版本时，已收录功能的状态为 `unknown`。版本表未收录的功能跳过版本检查。

维护者可在仓库根目录运行 `pnpm run update:qq`，核对 `packages-platforms/qq/src/data/qq.json` 的差异，再运行 `pnpm run test packages-platforms/qq`。如果已有条目缺失或同一功能出现冲突版本，脚本会保留原表并报告错误。
