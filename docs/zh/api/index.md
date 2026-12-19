# Node.js API

[公开入口与类型迁移](./migration) · [读取历史报告](../guide/reports#schema)

```ts
import { analyze, run } from 'mp-doctor'

const report = analyze({ outDir: 'build', targets: { ios: '15.0' } })
console.log(report.summary, report.packages)
run({ outDir: 'build', reports: ['json'] })
```

`analyze(options)` 同步返回完整报告。指定 `updateBaseline` 时会写入基线。`run(options, print?)` 还会按配置输出报告，第二个参数可接收终端文本。

`report.packages['']` 是主包字节数。`findings` 包含已支持的特性。通过 `failed` 获取阈值判断结果。

`defineConfig(options)` 原样返回选项，提供 TypeScript 类型提示。可从 `mp-doctor` 导入 `MpDoctorOptions`、`Finding` 和 `Report` 类型。

`resolveConfig(options)` 无需读取产物，返回当前适配器 `adapter`、合并后的 `config`、可用规则 `rules` 和预设 `presets`。通过 `platforms` 注册[附加平台](../developer/platform)，通过 `platform` 选择平台。报告中的 `platform` 和 `targets` 记录实际选项。

`resolveConfig` 返回 `ResolvedConfig`。其中的 `config` 是配置快照 `ConfigSnapshot`，包含绝对路径、目标版本和展开后的规则设置。`extends` 为空数组，避免再次应用预设。复用快照时，保留原配置中的 `platforms`、`plugins` 和 `customRules` 注册信息。扫描时会校验磁盘路径。

报告格式名称使用 `ReportFormat`。`customRules[].check` 的参数使用 `CustomRuleContext`。`mp-doctor` 原有的 `RuleContext` 仍指向该类型。SDK 导出的 `RuleContext` 仍指向 `create` 使用的 `PluginRuleContext`。

```ts
import { analyze, resolveConfig } from 'mp-doctor'
import type { MpDoctorOptions } from 'mp-doctor'

function scan(options: MpDoctorOptions) {
  const { config } = resolveConfig(options)
  return analyze({ ...options, ...config })
}
```

`resolveConfig().ruleMetadata` 按完整规则标识索引查询结果，与 CLI 的 `rules` 输出和规则文档共用数据。通过 `rules` 获取可执行定义，通过 `config.rules` 获取合并后的实际等级和参数。

```ts
import { resolveConfig } from 'mp-doctor'

const { ruleMetadata } = resolveConfig()
const rule = ruleMetadata['wechat/package-size']
console.log(rule?.defaultOptions, rule?.example)
```

## 文件体积与跨包引用

设置 `reportOptions.includeFileSizes: true` 可在 `sizeAnalysis.fileSizes` 中按扫描顺序查看所有选中文件的路径、所属包、类型和字节数。启用 `reportOptions.includeReferences` 后，`sizeAnalysis.mainPackageSources` 列出主包文件的入口和 npm 依赖名，`sizeAnalysis.packageReferences` 按来源包和目标包汇总引用。

主包入口包括应用、自定义标签栏和主包页面。每个文件只列一次，`entries` 保留全部来源入口。页面跳转不参与主包加载路径的计算。跨包统计只计两端都选中的引用，跳过 `app.json` 中的页面和路由声明。每对包分别统计引用次数、目标文件数和去重后的目标字节数。空字符串表示主包。

## 文件依赖图

```ts
import { analyze, createReferenceGraph, findReferenceChains } from 'mp-doctor'

const report = analyze({
  outDir: 'build',
  reportOptions: { includeReferences: true, includeFileSizes: true },
})
const graph = createReferenceGraph(report.references ?? [])
console.log(graph.outgoing.get('app.js'))
console.log(graph.incoming.get('images/logo.png'))
console.log(findReferenceChains(graph, 'images/logo.png', { limit: 10 }))
```

仅在请求导出或规则订阅 `references(graph)` 时采集引用。只有显式开启导出时，报告才包含 `references`。每次静态引用保留一条记录，`from` 和 `to` 是相对于构建目录的路径，`kind` 区分模块导入、require、组件、模板、样式、资源和路由。`offset` 从去掉 BOM 后的源文件开头以 UTF-16 码元计数，从 0 开始。

内置适配器会解析选中文件中的引用，目标可以是排除扫描的文件。动态路径、外部链接和缺失目标不会进入依赖图。增量扫描会恢复缓存中的引用，并在候选目标变化时重新解析。

`findReferenceChains(graph, file, options?)` 返回 `{ file, chains, truncated }`。每条路径的 `references` 按引用源到目标排列，`reason` 为 `root`、`cycle` 或 `depth`。达到路径数量或深度限制且仍有引用未遍历时，`truncated` 为 `true`。默认最多返回 50 条路径，每条最多 100 次引用，可通过 `limit` 和 `maxDepth` 调整。

## 报告对比

```ts
import { analyze, compareReports } from 'mp-doctor'

const reportOptions = { includeFileSizes: true }
const previous = analyze({ outDir: 'build/old', reportOptions })
const current = analyze({ outDir: 'build/new', reportOptions })
const diff = compareReports(previous, current)
console.log(diff.added.length, diff.totalBytes.delta)
console.log(diff.fileSizeChanges, diff.dependencySizeChanges)
```

两次扫描均开启 `reportOptions.includeFileSizes` 时，`fileSizeChanges` 列出文件体积变化。两份报告均含 npm 统计时，`dependencySizeChanges` 列出依赖体积变化。两组结果按字节变化绝对值降序排列。

`compareReports` 接受同一平台的两份报告，返回 `ReportComparison`。详见[报告对比](../guide/reports#报告对比)。

## 批量扫描

```ts
import { runBatch } from 'mp-doctor'

const batch = runBatch([
  {
    platform: 'mp-weixin',
    targets: { wechatBaseLibrary: '2.30.0' },
    reports: ['json'],
  },
  {
    platform: 'mp-alipay',
    targets: { alipayBaseLibrary: '2.7.0' },
    reports: ['json'],
  },
])
console.log(
  batch.failed,
  batch.reports.map(report => report.summary),
)
```

`analyzeBatch(scans)` 与 `runBatch(scans, print?)` 均按输入顺序返回各平台的完整报告，任一平台达到失败阈值时 `failed` 为 `true`。每项使用独立的 `MpDoctorOptions`。至少提供一个平台，平台标识须唯一。两者均按顺序应用基线更新，只有 `runBatch` 输出报告。文件报告默认写入 `reports/mp-doctor/{platform}`，自定义输出目录须互不相同。所有报告和基线路径都应位于全部构建目录之外。

## 历史报告

`analyzeTrend(reports, by?)` 接受报告快照或内存中的报告。选择 `commit`、`time` 或 `version` 时，在每份报告的 `build` 中提供对应字段。`ReportTrend.growth` 用从 1 开始的序号标识排序后 `builds` 数组中的位置。

```ts
import { readFileSync } from 'node:fs'
import { formatTrend } from '@mp-doctor/reporter'
import { analyzeTrend, parseReportSnapshot } from 'mp-doctor'

const reports = ['a.json', 'b.json', 'c.json'].map(path =>
  parseReportSnapshot(JSON.parse(readFileSync(path, 'utf8'))),
)
const html = formatTrend(analyzeTrend(reports), 'html')
```
