<div align="center">

<img src="./docs/public/logo.svg" width="96" height="96" alt="MP Doctor" />

# MP Doctor

[mp-doctor.ntnyq.dev](https://mp-doctor.ntnyq.dev/zh/)

[English](./README.md) | 简体中文

[![CI](https://github.com/mp-doctor/mp-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/mp-doctor/mp-doctor/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/mp-doctor.svg)](https://www.npmjs.com/package/mp-doctor)

</div>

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

HTML 报告按 npm 包展示体积和各级别的诊断数量。点击包名可精确筛选诊断。使用 `--include-references` 或设置 `reportOptions.includeReferences: true` 后，可点击最大文件列表或诊断中的产物路径，离线查询引用链。

HTML 报告的矩形树图按字节数分配面积。默认可从包查看各文件类型的体积。使用 `--include-file-sizes` 可逐层查看目录和文件，使用下拉列表可选择较小的文件和空文件。使用 `--include-references` 可在依赖关系图中查看直接引用当前文件的来源和当前文件引用的目标。点击文件可继续追踪。

开启 `--include-references` 后，分包依赖图按方向展示跨包引用次数、目标文件数和体积。主包来源表可按入口和 npm 依赖筛选，共享文件仅计一次。

兼容性汇总按目标环境统计有支持结果的诊断次数，同一条诊断可计入多个环境。规则分布按当前平台、规则和严重程度统计报告中保留的诊断。点击兼容性数量或规则名可筛选诊断，支持与搜索、严重程度和依赖筛选组合使用。CSV 仅导出筛选结果。

可单独启用 `mp/unused-asset`、`mp/circular-dependency` 和 `mp/duplicate-dependency`，检查可能未使用的资源、循环依赖和跨包重复的 npm 依赖。微信项目还可启用 `wechat/unused-component` 检查组件声明。

在 `size` 预设中，`mp/multiple-dependency-versions` 比较产物中保留的 npm 清单版本，`mp/duplicate-script` 检查内容相同的非空脚本。可按需启用 `mp/unused-page` 和 `mp/unused-style`，检查静态路由无法到达的页面和可能未使用的样式类。

使用 `batch` 按平台分别保存报告，使用 `why` 查询产物的静态引用链。保留同一平台两次扫描的 JSON 报告后，可用 `compare` 查看风险和包体积变化。

```sh
pnpm exec mp-doctor doctor dist/build/mp-weixin
pnpm exec mp-doctor graph dist/build/mp-weixin > graph.dot
pnpm exec mp-doctor platforms
pnpm exec mp-doctor explain mp/large-script
pnpm exec mp-doctor size dist/build/mp-weixin --json --include-file-sizes --include-references
pnpm exec mp-doctor batch mp-weixin mp-toutiao mp-alipay mp-qq mp-baidu mp-xhs -r json --include-references
pnpm exec mp-doctor why common/vendor.js --from reports/mp-doctor/mp-weixin/report.json
pnpm exec mp-doctor compare previous.json reports/mp-doctor/mp-weixin/report.json

pnpm exec mp-doctor compare previous.json current.json --max-new-errors 0 --max-total-growth 5% --markdown
pnpm exec mp-doctor trend previous.json current.json latest.json --html > trend.html
```

[CI 接入指南](https://mp-doctor.ntnyq.dev/zh/guide/baseline)提供 GitHub Actions 可复用工作流和 GitLab CI 示例。使用 `--max-file-growth`、`--max-dependency-growth` 和 `--max-subpackage-growth` 指定默认值或 `名称=阈值`。文件阈值要求两次扫描均启用 `--include-file-sizes`。

CLI、Node.js API 和构建插件共享检查逻辑。支持 Vite、Rollup、Rolldown、Webpack、Rspack、esbuild 和 Bun。

在 `extends` 中选择 `production`、`size` 或 `legacy`，分别检查发布产物、体积或旧版环境兼容性。[构建插件](https://mp-doctor.ntnyq.dev/zh/guide/unplugin) 通过 `onScan` 提供扫描统计和相邻构建差异。

[使用指南](https://mp-doctor.ntnyq.dev/zh/guide/getting-started) · [规则索引](https://mp-doctor.ntnyq.dev/zh/rules/) · [规则开发](https://mp-doctor.ntnyq.dev/zh/developer/create-rule)

## 开发

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm run typecheck
pnpm run typecheck:dist
pnpm run test
pnpm run bench
pnpm docs:dev
```

工作区按职责将公开包分为三组。

- `packages/` 包含公共入口、CLI、报告生成器和构建工具插件。
- `packages-engine/` 包含分析核心、类型、规则 SDK、规则和预设。
- `packages-platforms/` 包含平台适配器和内置平台注册表。例如，`wechat/` 的包名为 `@mp-doctor/platform-wechat`，`registry/` 的包名为 `@mp-doctor/platforms`。

平台适配器共用的内部代码位于 `packages-platforms/_shared/`。测试通过 `#testing` 导入 `internal/testing.ts` 中的项目测试工具。

运行 `pnpm --filter "./playground/*" run check` 检查示例。

`pnpm run build` 会将内置规则所需的 Chrome 和 iOS Safari 兼容性数据打包到 `@mp-doctor/core` 中。修改规则的 MDN 路径或更新 `@mdn/browser-compat-data` 后，请重新构建。监听模式下的构建产物和引用其他 MDN 路径的规则会按需加载完整数据集。

构建 `@mp-doctor/rules` 时会提取规则所需的 core-js 模块入口以及 Chrome 和 iOS 的最低支持版本。更新 `core-js-compat` 或修改 `packages-engine/rules/src/javascript/polyfills.ts` 中的模块列表后，请重新构建。指定数字版本时使用内置数据。监听模式下的构建产物使用已安装的 `core-js-compat`。

运行 `pnpm run bench`，用 80 个生成的页面（482 个文件）测试 `analyze()`。基准覆盖推荐预设、体积预设，以及单独启用脚本、样式和模板规则的场景。每个场景先校验文件数和诊断数，再计时。计时范围排除样本生成、包构建和报告输出。请在同一台机器、相同 Node.js 版本下比较同一场景的平均耗时（`mean`，毫秒）和相对误差范围（`rme`）。

分包基准生成 20 个分包、1,000 个页面和 4,004 个文件，开启逐文件体积和静态引用采集。分别测量全量扫描、无改动重扫和修改单个脚本后的重扫。计时前对比增量结果与全量结果。单独运行该组可使用 `pnpm run bench packages/mp-doctor/tests/packages.bench.ts`。

运行 `pnpm run bench packages-engine/core/tests/large-scan.bench.ts`，在独立 Node.js 进程中分别扫描 500、2,000、10,000 和 30,000 个文件。每组样本包含 20 个分包和一个公共脚本，每个页面的 Source Map 内嵌 4 KiB 源码。基准依次执行首次增量扫描、三次无变化重建、单页面修改、公共脚本修改和目标版本变更，逐次核对相同输入下的全量扫描结果。

每次记录扫描耗时、缓存命中率、各类未命中次数、阶段耗时，以及垃圾回收后的常驻内存和堆内存。报告阶段统计 JSON 序列化耗时，进程峰值常驻内存包含结果校验。额外的 `stagesMs` 独立测量依赖图索引和环检测等操作。建议在同一台机器上对比结果，无变化重建取三次耗时的中位数。

首次扫描基准覆盖有无变量遮蔽的大型 JavaScript 包、脚本内容相同或各异的 500 个页面，以及 650 个页面分别引用后续扫描模块的场景。650 页基准覆盖内容相同和内容各异的依赖，另有两组在内容各异的依赖文件末尾或开头各触发一条诊断，用于比较源码片段对内存占用的影响。各场景均使用推荐预设和空的构建缓存，分别启动 3 个独立的 Node.js 进程，统计扫描耗时和峰值常驻内存（RSS）的中位数。耗时从模块导入完成后开始计算，峰值 RSS 统计整个子进程的内存占用。

[MIT](./LICENSE) © [ntnyq](https://github.com/ntnyq)
