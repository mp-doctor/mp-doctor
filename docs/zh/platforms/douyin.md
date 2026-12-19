# 抖音小程序

在 CLI、Node.js API 或构建插件中选择 `mp-toutiao`。默认扫描 `dist/build/mp-toutiao`。如需指定其他目录，可传入 CLI 的第一个位置参数或设置 `outDir`。

```sh
pnpm exec mp-doctor --platform mp-toutiao --douyin 2.30.0
pnpm exec mp-doctor rules douyin/api-version --platform mp-toutiao
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-toutiao',
  targets: { douyinBaseLibrary: '2.30.0', ios: '15', chrome: '90' },
  rules: { 'douyin/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## 检查范围

默认预设对 JavaScript、SJS、CSS 和 TTSS 执行通用检查，并启用以下平台规则。如需单独检查抖音平台规则，可使用 `douyin/recommended` 或 `douyin/strict`。

| 规则                                                                | 检查内容                                                                                                        |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [douyin/api-version](../rules/douyin/api-version)                   | 检查全局对象 `tt` 的方法调用。设置 `ignoreGuarded` 可跳过已有保护条件的调用。                                   |
| [douyin/component-version](../rules/douyin/component-version)       | 检查 TTML 内置组件，跳过全局或局部声明的同名自定义组件。                                                        |
| [douyin/missing-reference](../rules/douyin/missing-reference)       | 检查已注册页面的脚本和模板、组件脚本、本地导入、模板引用、SJS 和图片路径。                                      |
| [douyin/cross-package](../rules/douyin/cross-package)               | 检查静态引用是否符合主包、普通分包和独立分包的引用限制。                                                        |
| [douyin/duplicate-page](../rules/douyin/duplicate-page)             | 检查主包和分包中规范化后重复的页面路径。                                                                        |
| [douyin/invalid-tabbar](../rules/douyin/invalid-tabbar)             | 检查 `tabBar.list` 中的 `pagePath` 和本地图标 `iconPath`、`selectedIconPath`。                                  |
| [douyin/unregistered-page](../rules/douyin/unregistered-page)       | 检查全局 `tt` 导航调用和内置 `navigator` 的静态目标是否已注册。                                                 |
| [douyin/invalid-tabbar-route](../rules/douyin/invalid-tabbar-route) | 检查标签栏页面与普通页面的跳转方式。                                                                            |
| [douyin/invalid-component](../rules/douyin/invalid-component)       | 检查本地组件的 `.js`、`.json`、`.ttml` 文件及 `"component": true`。                                             |
| [douyin/package-size](../rules/douyin/package-size)                 | 按包汇总参与扫描的文件原始字节数。上限优先使用 `maxBytes`，其次使用 `maxPackageBytes`，两者都省略时只统计体积。 |

扫描器读取构建产物中的 `pages`、`subPackages` 或 `subpackages` 和 `usingComponents`。[普通分包](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/tutorial/basic-ability/subpackages/basic)可以引用主包文件，[独立分包](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/tutorial/basic-ability/subpackages/independent)需要在包内提供依赖。主包引用分包、分包之间相互引用都会触发诊断。设置 `reportOptions.includeReferences` 可在 JSON 中导出已解析的静态引用。

使用 `switchTab` 打开标签栏页面，使用 `navigateTo` 或 `redirectTo` 打开普通页面。`reLaunch` 可以打开两类页面。扫描器移除查询参数和片段后匹配路径，仅在已注册页面的脚本和模板中解析相对地址。动态地址、外部链接、局部同名宿主对象和自定义的 `navigator` 组件会跳过。

本地组件检查定位到 `usingComponents` 的声明路径，配置标记错误会附带组件 JSON 的关联位置。插件地址和 `view` 占位符会跳过。同时启用 `missing-reference` 时，缺失的组件脚本只报告一次。

## 兼容性数据

扫描时使用随包发布的离线版本表。更新脚本从抖音官方 [API 列表](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/api/overview)和[组件索引](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/component/overview/)获取详情页，提取明确标注的最低基础库版本，跳过从 1.0.0 开始支持和未标注版本的条目。扫描器检查相机和视频实例方法，以及内置 `camera`、`video` 和 `scroll-view` 的部分属性与事件。例如，`bindrefresherrefresh` 和 `catch:refresherrefresh` 使用同一最低版本。省略 `douyinBaseLibrary` 时，已知版本要求的兼容性状态为 `unknown`。

维护者可在仓库根目录运行 `pnpm run update:douyin`，核对 `packages-platforms/douyin/src/data/douyin.json` 的差异，再运行 `pnpm run test packages-platforms/douyin`。
