# 支付宝小程序

在 CLI、Node.js API 或构建插件中选择 `mp-alipay`。默认扫描 `dist/build/mp-alipay`。如需指定其他目录，可传入 CLI 的第一个位置参数或设置 `outDir`。

```sh
pnpm exec mp-doctor --platform mp-alipay --alipay 2.7.0
pnpm exec mp-doctor rules alipay/api-version --platform mp-alipay
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-alipay',
  targets: { alipayBaseLibrary: '2.7.0', ios: '15', chrome: '90' },
  rules: { 'alipay/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## 检查范围

默认预设对 JavaScript、SJS、CSS 和 ACSS 执行通用检查，并启用以下平台规则。如需单独检查支付宝平台规则，可使用 `alipay/recommended` 或 `alipay/strict`。

| 规则                                                                | 检查内容                                                                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [alipay/api-version](../rules/alipay/api-version)                   | 检查全局对象 `my` 的方法调用。设置 `ignoreGuarded` 可跳过已有保护条件的调用。                                   |
| [alipay/component-version](../rules/alipay/component-version)       | 检查 AXML 内置组件，跳过全局或局部声明的同名自定义组件。                                                        |
| [alipay/missing-reference](../rules/alipay/missing-reference)       | 检查已注册页面的脚本和模板、组件脚本、本地导入、模板引用、SJS 和图片路径。                                      |
| [alipay/cross-package](../rules/alipay/cross-package)               | 检查主包对分包的引用和分包之间的相互引用。                                                                      |
| [alipay/duplicate-page](../rules/alipay/duplicate-page)             | 检查主包和分包中规范化后重复的页面路径。                                                                        |
| [alipay/invalid-tabbar](../rules/alipay/invalid-tabbar)             | 检查 `tabBar.items` 中的 `pagePath` 和本地图标 `icon`、`activeIcon`。                                           |
| [alipay/unregistered-page](../rules/alipay/unregistered-page)       | 检查全局 `my` 导航调用和内置 `navigator` 的静态目标是否已注册。                                                 |
| [alipay/invalid-tabbar-route](../rules/alipay/invalid-tabbar-route) | 检查标签栏页面与普通页面的跳转方式。                                                                            |
| [alipay/invalid-component](../rules/alipay/invalid-component)       | 检查本地组件的 `.js`、`.json`、`.axml` 文件及 `"component": true`。                                             |
| [alipay/package-size](../rules/alipay/package-size)                 | 按包汇总参与扫描的文件原始字节数。上限优先使用 `maxBytes`，其次使用 `maxPackageBytes`，两者都省略时只统计体积。 |

扫描器读取构建产物中的 `pages`、`subPackages` 和 `usingComponents`。每个已注册页面需要 JavaScript 文件和 AXML 模板。[分包](https://opendocs.alipay.com/mini/framework/subpackages)可以引用本包和主包的文件。扫描器读取 `image`、`include` 和 `import` 的 `src` 属性，以及 [`import-sjs`](https://opendocs.alipay.com/mini/framework/sjs) 的 `from` 属性，跳过动态路径和外部链接。设置 `reportOptions.includeReferences` 可在 JSON 中导出已解析的引用。

使用 `switchTab` 打开标签栏页面，使用 `navigateTo` 或 `redirectTo` 打开普通页面。`reLaunch` 可以打开两类页面。扫描器移除查询参数和片段后匹配路径，仅在已注册页面的脚本和模板中解析相对地址。动态地址、外部链接、局部同名宿主对象和自定义的 `navigator` 组件会跳过。

本地组件检查定位到 `usingComponents` 的声明路径，配置标记错误会附带组件 JSON 的关联位置。插件地址和 `view` 占位符会跳过。同时启用 `missing-reference` 时，缺失的组件脚本只报告一次。

## 兼容性数据

扫描器使用从[支付宝官方文档仓库](https://github.com/AlipayDocs/open-docs/tree/main/mini)生成的离线版本表。版本表收录明确标注单一最低基础库版本的 `my` 直接方法和内置组件，跳过客户端版本、组件属性、嵌套 API 和分别标注 1.x 与 2.x 版本要求的条目。省略 `alipayBaseLibrary` 时，已知版本要求的兼容性状态为 `unknown`。

在仓库根目录运行 `pnpm run update:alipay`，核对 `packages-platforms/alipay/src/data/alipay.json` 的差异，再运行 `pnpm run test packages-platforms/alipay`。
