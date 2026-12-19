# MP Doctor

[English](./README.md) | 简体中文

[![CI](https://github.com/mp-doctor/mp-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/mp-doctor/mp-doctor/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/mp-doctor.svg)](https://www.npmjs.com/package/mp-doctor)

MP Doctor 静态分析小程序构建产物，检查 JavaScript、正则表达式、样式和宿主 API 的兼容性。内置适配器均检查页面注册、页面跳转、本地组件、文件引用、分包依赖和包体积。微信适配器还检查废弃 API、WXS 语法和 Skyline 样式。

升级前请核对各包版本，参阅[兼容性约定、迁移指南与常见问题](https://mp-doctor.ntnyq.dev/zh/api/migration)。

## 快速开始

需要 Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`。构建小程序后执行以下命令。

```sh
pnpm add -D mp-doctor
pnpm exec mp-doctor dist/build/mp-weixin
```

默认平台为微信小程序。扫描[抖音小程序](https://mp-doctor.ntnyq.dev/zh/platforms/douyin)、[支付宝小程序](https://mp-doctor.ntnyq.dev/zh/platforms/alipay)、[QQ 小程序](https://mp-doctor.ntnyq.dev/zh/platforms/qq)、[百度智能小程序](https://mp-doctor.ntnyq.dev/zh/platforms/baidu)或[小红书小程序](https://mp-doctor.ntnyq.dev/zh/platforms/xhs)时，指定平台及对应的最低基础库版本。

```sh
pnpm exec mp-doctor --platform mp-toutiao --douyin 2.30.0
pnpm exec mp-doctor --platform mp-alipay --alipay 2.7.0
pnpm exec mp-doctor --platform mp-qq --qq 1.14.0
pnpm exec mp-doctor --platform mp-baidu --baidu 3.60.2
pnpm exec mp-doctor --platform mp-xhs --xhs 3.148.0
```

在项目根目录创建 `mp-doctor.config.ts`，按项目最低版本调整目标。

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  extends: ['recommended'],
  targets: { ios: '15.0', chrome: '80', wechatBaseLibrary: '2.30.0' },
  rules: { 'js/no-intl': 'error' },
  reports: ['console', 'html'],
  failOn: 'error',
})
```

HTML 报告展示主包、分包和总体积。启用 `performance` 预设可检查重复资源。通过 `wechat/main-package-size` 和 `wechat/total-package-size` 分别设置主包和总包的 `maxBytes`。设置 `reportOptions.includeReferences: true` 可在 JSON 中导出静态文件引用。

设置 `reportOptions.includeFileSizes: true` 可在 `sizeAnalysis.fileSizes` 中按扫描顺序查看所有选中文件的路径、所属包、类型和字节数。启用 `reportOptions.includeReferences` 后，`sizeAnalysis.mainPackageSources` 列出主包文件的入口和 npm 依赖名，`sizeAnalysis.packageReferences` 按来源包和目标包汇总引用。

HTML 报告的矩形树图按字节数分配面积。默认可从包查看各文件类型的体积。使用 `--include-file-sizes` 可逐层查看目录和文件，使用下拉列表可选择较小的文件和空文件。使用 `--include-references` 可在依赖关系图中查看直接引用当前文件的来源和当前文件引用的目标。点击文件可继续追踪。

开启 `--include-references` 后，分包依赖图按方向展示跨包引用次数、目标文件数和体积。主包来源表可按入口和 npm 依赖筛选，共享文件仅计一次。

兼容性汇总按目标环境统计有支持结果的诊断次数，同一条诊断可计入多个环境。规则分布按当前平台、规则和严重程度统计报告中保留的诊断。点击兼容性数量或规则名可筛选诊断，支持与搜索、严重程度和依赖筛选组合使用。CSV 仅导出筛选结果。

使用 `batch` 按平台分别保存报告，使用 `why` 查询产物的静态引用链。保留同一平台两次扫描的 JSON 报告后，可用 `compare` 查看风险和包体积变化。

```sh
pnpm exec mp-doctor batch mp-weixin mp-toutiao mp-alipay mp-qq mp-baidu mp-xhs -r json --include-references
pnpm exec mp-doctor why common/vendor.js --from reports/mp-doctor/mp-weixin/report.json
pnpm exec mp-doctor compare previous.json reports/mp-doctor/mp-weixin/report.json

pnpm exec mp-doctor compare previous.json current.json --max-new-errors 0 --max-total-growth 5% --markdown
pnpm exec mp-doctor trend previous.json current.json latest.json --html > trend.html
```

CLI、Node.js API 和构建插件共享检查逻辑。支持 Vite、Rollup、Rolldown、Webpack、Rspack、esbuild 和 Bun。

在 `extends` 中选择 `production`、`size` 或 `legacy`，分别检查发布产物、体积或旧版环境兼容性。[构建插件](https://mp-doctor.ntnyq.dev/zh/guide/unplugin) 通过 `onScan` 提供扫描统计和相邻构建差异。

扫描 JSON 使用 `schemaVersion: 1`，支持读取无版本标记的旧报告。详见[报告兼容策略](https://mp-doctor.ntnyq.dev/zh/guide/reports#schema)。 使用 `parseReportSnapshot` 校验比较字段，使用 `parseReportReferences` 校验引用列表。

[使用指南](https://mp-doctor.ntnyq.dev/zh/guide/getting-started) · [规则索引](https://mp-doctor.ntnyq.dev/zh/rules/) · [规则开发](https://mp-doctor.ntnyq.dev/zh/developer/create-rule)
