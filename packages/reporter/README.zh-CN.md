# @mp-doctor/reporter

[English](./README.md) | 简体中文

输出终端、JSON、HTML 和 SARIF 报告。

```sh
pnpm add -D @mp-doctor/reporter
```

HTML 展示各包原始体积、预算占用率、最大文件和按需启用的重复资源分组。JSON 报告通过 `sizeAnalysis` 保留这些统计。

HTML 报告按 npm 包展示体积和各级别的诊断数量。点击包名可精确筛选诊断。使用 `--include-references` 或设置 `reportOptions.includeReferences: true` 后，可点击最大文件列表或诊断中的产物路径，离线查询引用链。

HTML 报告的矩形树图按字节数分配面积。默认可从包查看各文件类型的体积。使用 `--include-file-sizes` 可逐层查看目录和文件，使用下拉列表可选择较小的文件和空文件。使用 `--include-references` 可在依赖关系图中查看直接引用当前文件的来源和当前文件引用的目标。点击文件可继续追踪。

矩形树图每层最多显示 100 项。条目较多时按体积排序并分组，选择分组可继续查看。路径输入框最多列出 100 个匹配项，输入更多字符可缩小范围。

开启 `--include-references` 后，分包依赖图按方向展示跨包引用次数、目标文件数和体积。主包来源表可按入口和 npm 依赖筛选，共享文件仅计一次。

兼容性汇总按目标环境统计有支持结果的诊断次数，同一条诊断可计入多个环境。规则分布按当前平台、规则和严重程度统计报告中保留的诊断。点击兼容性数量或规则名可筛选诊断，支持与搜索、严重程度和依赖筛选组合使用。CSV 仅导出筛选结果。

将 `@mp-doctor/core` 的 `compareReports` 返回值传给 `formatComparison(diff)` 可生成纯文本，传给 `formatComparison(diff, 'html')` 可生成独立 HTML 文档。 使用 `formatComparison(diff, 'markdown')` 生成包含风险数量、源码位置、体积增量和优化建议的 CI 摘要。

使用 `formatComparison(diff, 'markdown')` 生成 GitHub Actions 任务摘要。每张表最多显示 50 行，超限项排在前面。

两次扫描均开启 `reportOptions.includeFileSizes` 时，`fileSizeChanges` 列出文件体积变化。两份报告均含 npm 统计时，`dependencySizeChanges` 列出依赖体积变化。两组结果按字节变化绝对值降序排列。

映射成功时，终端和 HTML 同时显示源码与产物位置。JSON 在产物的 `file`、`line` 和 `column` 之外，通过 `source` 保存源码位置。行列从 1 开始。生成 HTML 时默认启用 `reportOptions.includeSourceContext`。映射文件提供 `sourcesContent` 时，`sourceSnippet` 包含命中行和前后各一行，同次扫描生成的 JSON 也会保留这些内容。设置为 `false` 可关闭源码片段，设置为 `true` 可在仅生成 JSON 时收集源码片段。扫描器不会根据映射中的源码路径读取原始文件。

在 HTML 中使用 **Code origin** 筛选，或将 `reportOptions.origin` 设为 `'application'`（业务代码）或 `'dependency'`（第三方依赖）。扫描器优先从源码路径中最内层的 `node_modules`、`node-modules` 或 `miniprogram_npm` 目录识别依赖，再检查产物路径。未识别出依赖的诊断归入 **Application**。

`relatedLocations` 按规则上报顺序列出关联文件、行列和可选说明。各位置使用各自的 Source Map。JSON 和 HTML 保留产物和源码位置。SARIF 优先使用本地源码路径，主位置映射成功时，产物位置排在关联位置列表首位。

扫描 JSON 使用 `schemaVersion: 1`，支持读取无版本标记的旧报告。详见[报告兼容策略](https://mp-doctor.ntnyq.dev/zh/guide/reports#schema)。

用 `formatTrend(history, 'html')` 将 `analyzeTrend` 的结果渲染为离线趋势报告。

[使用文档](https://mp-doctor.ntnyq.dev/zh/)
