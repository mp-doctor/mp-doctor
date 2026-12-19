# @mp-doctor/core

[English](./README.md) | 简体中文

与平台无关的构建产物分析引擎。

```sh
pnpm add -D @mp-doctor/core
```

适配器的 `host.globalVersions` 使用版本字符串表示最低基础库版本，使用 `false` 表示逻辑层不提供该全局对象。六个内置平台均将 `window`、`document`、`navigator` 和 `localStorage` 报告为 `unsupported`。

构建前可调用 `resolveConfig(platforms, options)` 查询配置，返回类型为 `ResolvedConfig`。其中的 `config` 是包含绝对路径和已展开预设的 `ConfigSnapshot`。使用快照扫描时，需一并提供原配置中的 `platforms`、`plugins` 和 `customRules` 注册信息。

启用 `reportOptions.includeReferences` 后，使用 `createReferenceGraph(report.references ?? [])` 按构建目录相对路径查询文件的引用和被引用关系。

设置 `reportOptions.includeFileSizes: true` 可在 `sizeAnalysis.fileSizes` 中按扫描顺序查看所有选中文件的路径、所属包、类型和字节数。启用 `reportOptions.includeReferences` 后，`sizeAnalysis.mainPackageSources` 列出主包文件的入口和 npm 依赖名，`sizeAnalysis.packageReferences` 按来源包和目标包汇总引用。

报告中的 `sizeAnalysis.dependencies` 按 npm 包名合并各安装目录的文件，按总字节数降序排列。每个 `DependencySize` 包含包名 `name`、文件数 `files`、总字节数 `bytes` 和各分包的字节数 `byPackage`。空键表示主包。

使用 `analyzeBatch(platforms, scans, output?)` 依次扫描多个平台，使用 `compareReports(previous, current)` 对比同一平台的两份报告，使用 `findReferenceChains(graph, file)` 查询引用链。

使用 `isScanError(cause)` 识别配置和路径校验完成后发生的产物扫描或基线处理异常。

两次扫描均开启 `reportOptions.includeFileSizes` 时，`fileSizeChanges` 列出文件体积变化。两份报告均含 npm 统计时，`dependencySizeChanges` 列出依赖体积变化。两组结果按字节变化绝对值降序排列。

通过 `createIncrementalAnalyzer(platforms, (report, { stats }) => console.log(stats.cacheHitRate, stats.cacheMisses, stats.timings))` 查看缓存命中率、未命中原因及阶段耗时（毫秒）。仅计入体积的文件不参与命中率计算。每个实际检查的文件记录一个未命中原因。核心包在输出前调用回调，此时 `timings.report` 为零。构建插件在调用 `onScan` 前完成报告输出计时。

扫描 JSON 使用 `schemaVersion: 1`，支持读取无版本标记的旧报告。详见[报告兼容策略](https://mp-doctor.ntnyq.dev/zh/guide/reports#schema)。 使用 `parseReportSnapshot` 校验比较字段，使用 `parseReportReferences` 校验引用列表。

用 `analyzeTrend(reports, by?)` 按输入顺序、提交、时间或版本分析同一平台的至少两次扫描。

[使用文档](https://mp-doctor.ntnyq.dev/zh/)
