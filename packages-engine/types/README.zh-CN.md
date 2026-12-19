# @mp-doctor/types

[English](./README.md) | 简体中文

MP Doctor 的报告、规则与平台适配器类型。

```sh
pnpm add -D @mp-doctor/types
```

文本规则使用 `CustomRuleContext`，插件规则使用 `PluginRuleContext`。本包原有的 `RuleContext` 仍指向文本规则上下文。推荐将 `Reporter`、`SharedAnalyzer`、`Emit` 和 `Link` 依次迁移到 `ReportFormat`、`AnalyzerFactory`、`MatchEmitter` 和 `DependencyHandler`。

`SizeAnalysis` 描述各包的原始文件体积、预算和重复资源。`Reference` 表示一次静态引用，`ReferenceGraph` 按源文件和目标文件建立索引。

报告中的 `sizeAnalysis.dependencies` 按 npm 包名合并各安装目录的文件，按总字节数降序排列。每个 `DependencySize` 包含包名 `name`、文件数 `files`、总字节数 `bytes` 和各分包的字节数 `byPackage`。空键表示主包。

`BatchReport` 包含按扫描顺序排列的平台报告，`ReportComparison` 描述风险和体积变化，`ReferenceChainResult` 包含引用链和截断标记。

使用 `MpDoctorPluginOptions` 配置构建模式。回调参数 `BuildScanResult` 包含报告、`ScanStats` 和可选的 `ReportComparison`。

[公开入口与类型迁移](https://mp-doctor.ntnyq.dev/zh/api/migration)

`BuildMetadata` 记录构建标识。`ReportTrend` 包含有序构建记录、问题变化和连续增长区间。

[使用文档](https://mp-doctor.ntnyq.dev/zh/)
