# 报告

终端按等级和特性汇总命中次数、涉及文件数和首个位置。支持颜色的终端会突出显示诊断等级、文件位置和汇总数字。重定向时默认输出纯文本。可用 `--color` 强制着色，或用 `--no-color` 关闭颜色。

多平台项目可将 `reportDir` 设为 `reports/mp-doctor/{platform}`，分别写入 `mp-weixin`、`mp-toutiao`、`mp-alipay`、`mp-qq`、`mp-baidu` 和 `mp-xhs` 子目录。

各报告均包含所选平台和目标版本。SARIF 将这两个字段写入 `runs[].properties.platform` 和 `runs[].properties.targets`。

JSON 保留逐项诊断，默认写入 `reports/mp-doctor/report.json`。打开 `reports/mp-doctor/index.html` 可按等级、特性、文件、依赖名或分包筛选，下载完整 JSON 或当前筛选结果的 CSV。报告包含产物片段，应保存在上传目录之外。CI 可用 `--report sarif` 生成 `reports/mp-doctor/report.sarif`。

报告文件和基线文件应使用不同路径，且均须位于本次扫描的所有构建目录之外。MP Doctor 在检查路径前解析符号链接，拒绝覆盖有多个硬链接的文件。批量扫描可以共用基线，写入报告时各平台须使用独立目录。

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  reports: ['console', 'html', 'json', 'sarif'],
  reportOptions: {
    includeGuarded: false,
    includeSupported: false,
    includeExisting: false,
    minSeverity: 'warn',
  },
  failOn: 'error',
})
```

默认展示所有命中。筛选选项只影响展示条目，汇总、返回结果和失败判定始终基于完整分析。`reports: []` 关闭报告输出。

## Source Map 与代码来源

MP Doctor 读取脚本和样式末尾的 `sourceMappingURL` 注释，支持构建目录内的外部文件、Base64 和百分号编码的内联 JSON。没有注释时，扫描器查找 `app.js.map` 等同名相邻文件。扫描器支持普通第 3 版 Source Map，以映射文件所在目录为基准解析相对路径，并处理 `sourceRoot`。映射文件缺失、指向远程地址或无法使用时，保留产物位置。可启用 `mp/invalid-source-map` 检查缺失的本地引用和映射文件结构。

映射成功时，终端和 HTML 同时显示源码与产物位置。JSON 在产物的 `file`、`line` 和 `column` 之外，通过 `source` 保存源码位置。行列从 1 开始。生成 HTML 时默认启用 `reportOptions.includeSourceContext`。映射文件提供 `sourcesContent` 时，`sourceSnippet` 包含命中行和前后各一行，同次扫描生成的 JSON 也会保留这些内容。设置为 `false` 可关闭源码片段，设置为 `true` 可在仅生成 JSON 时收集源码片段。源码片段只取自映射文件的内嵌内容。

当映射指向中间脚本或样式文件时，扫描器在构建目录索引中查找下一层本地映射。每层相对路径以各自的映射文件为基准，最多追踪 16 层。遇到缺失的映射片段、循环引用或远程地址时，报告保留最后一个有效位置。增量扫描跟踪中间产物和映射文件路径，包括尚未生成的同名相邻映射文件。

在 HTML 中使用 **Code origin** 筛选，或将 `reportOptions.origin` 设为 `'application'`（业务代码）或 `'dependency'`（第三方依赖）。扫描器优先从源码路径中最内层的 `node_modules`、`node-modules` 或 `miniprogram_npm` 目录识别依赖，再检查产物路径。未识别出依赖的诊断归入 **Application**。

`relatedLocations` 按规则上报顺序列出关联文件、行列和可选说明。各位置使用各自的 Source Map。JSON 和 HTML 保留产物和源码位置。SARIF 优先使用本地源码路径，主位置映射成功时，产物位置排在关联位置列表首位。

## 体积分析

`report.packages` 保留各包的字节数，空字符串表示主包。`report.sizeAnalysis` 提供总字节数、各包按文件类型统计的体积、体积最大的十个文件及已启用的预算。统计包含选中的 Source Map，排除 `exclude` 匹配的文件。计量依据是构建目录中的原始文件，平台打包和压缩会改变最终体积。

HTML 表格显示各包及合计的预算占用率。多条预算同时适用时，表格显示最小上限，各条规则独立报告。启用 `mp/duplicate-asset` 后，`duplicateAssets` 按冗余字节数降序排列，`duplicateBytes` 仅累计每组首份文件之外的副本。诊断筛选和 CSV 导出只作用于诊断表。

设置 `reportOptions.includeReferences: true` 可在 JSON 中保存静态引用，详见 [文件依赖图](../api/#文件依赖图)。

## npm 依赖与引用链

报告中的 `sizeAnalysis.dependencies` 按 npm 包名合并各安装目录的文件，按总字节数降序排列。每个 `DependencySize` 包含包名 `name`、文件数 `files`、总字节数 `bytes` 和各分包的字节数 `byPackage`。空键表示主包。

统计覆盖全部选中文件，包含 Source Map。扫描器按构建路径中最内层的 `node_modules`、`node-modules` 或 `miniprogram_npm` 目录识别依赖。仅由 Source Map 识别的依赖会显示诊断数量，体积显示为破折号，避免将整个合并文件计入单个依赖。

点击依赖名称可按完整包名筛选诊断。包名、搜索词和严重级别同时生效。CSV 导出筛选后的诊断，JSON 保留报告中的全部数据。

HTML 报告的矩形树图按字节数分配面积。默认可从包查看各文件类型的体积。使用 `--include-file-sizes` 可逐层查看目录和文件，使用下拉列表可选择较小的文件和空文件。使用 `--include-references` 可在依赖关系图中查看直接引用当前文件的来源和当前文件引用的目标。点击文件可继续追踪。

开启 `--include-references` 后，分包依赖图按方向展示跨包引用次数、目标文件数和体积。主包来源表可按入口和 npm 依赖筛选，共享文件仅计一次。

运行 `mp-doctor size dist/build/mp-weixin --include-references` 查看优化建议。HTML 和 JSON（`sizeAnalysis.recommendations`）也会列出建议。扫描器将仅由同一分包使用的主包文件按依赖关系分组，组件的脚本、配置、模板、样式和循环依赖一起评估。主包中的同名 npm 依赖须整体满足条件，Source Map 不计入迁移体积。

| 状态          | 含义                                                   |
| ------------- | ------------------------------------------------------ |
| `recommended` | 已通过静态检查和已配置的预算检查                       |
| `review`      | 需要复核动态路径或平台分包策略                         |
| `blocked`     | 存在包间引用冲突、目标路径冲突、预算超限或无可合并副本 |

`reasons` 列出原因和相关路径。开启引用收集后，遇到计算生成的模块路径或模板、样式资源路径时，扫描器会保守地将本次扫描中其余可行建议标为 `review`，并记录首个相关文件。旧报告缺少状态时显示 `unassessed`。

迁移保留原相对路径，假定同时更新引用。`projection.main` 和 `projection.target` 分别显示迁移前后体积、已配置的上限和超限字节数。独立分包无法继续引用主包文件。每组单独评估，实施多组迁移前应重新核算目标预算。迁移仅减少主包体积（`main`），总体积不变。受阻迁移的 `estimatedBytes` 是假设解除限制后可转移的字节数。

启用 `mp/duplicate-asset` 后，`theoreticalBytes` 为只保留一份资源时的理论节省量。`estimatedBytes` 按实际需保留的 `retainedFiles` 计算总包收益（`total`）。普通分包可复用现有主包副本，独立分包保留本地副本。缺少可共享的主包副本时，每个包保留一份。已分配给可行迁移的资源不再计入合并收益。所有数值均按压缩前字节数计算。

兼容性汇总按目标环境统计有支持结果的诊断次数，同一条诊断可计入多个环境。规则分布按当前平台、规则和严重程度统计报告中保留的诊断。点击兼容性数量或规则名可筛选诊断，支持与搜索、严重程度和依赖筛选组合使用。CSV 仅导出筛选结果。

每侧每页最多展示六个相邻文件。同一对文件的重复引用按类型合并并显示次数。矩形树图、依赖关系图和引用链均可离线使用。

矩形树图每层最多显示 100 项。条目较多时按体积排序并分组，选择分组可继续查看。路径输入框最多列出 100 个匹配项，输入更多字符可缩小范围。

运行 `mp-doctor dist/build/mp-weixin -r html --include-file-sizes --include-references`，在 HTML 报告中输入相对构建目录的路径，或点击最大文件和诊断中的产物路径。展开引用链可查看引用类型和从零开始的 UTF-16 偏移量。点击链中的来源文件可继续查询。每次最多显示 50 条链，每条最多 100 次引用，遇到循环时停止并标记原因。

## AI 修复提示词

在 `reports` 中加入 `'prompt'`，在本地生成 `prompt.md`。默认写入最多 50 条新增警告和错误，包含位置和修复建议。通过 `reportOptions.prompt` 的 `maxFindings`、`includeExisting`、`includeSuggestion` 和 `includeSnippet` 调整内容。代码片段默认关闭，分享前请检查文件内容。

## 报告对比

`riskCounts` 分别统计两份报告中错误与警告的数量和变化，包含严重程度调整。两份报告都有重复资源统计时，`duplicateBytes` 给出变化量。当前报告的 `recommendations` 用于生成优化建议摘要。Markdown 按预计减少的字节数列出最多 10 条候选建议，单独统计被阻止的操作。

两次扫描均开启 `reportOptions.includeFileSizes` 时，`fileSizeChanges` 列出文件体积变化。两份报告均含 npm 统计时，`dependencySizeChanges` 列出依赖体积变化。两组结果按字节变化绝对值降序排列。

两份报告均包含完整文件体积时，`compare` 按净增量列出前十项增长来源，JSON 的 `growthDrivers` 保留全部正增长项。业务文件按路径统计，npm 文件按依赖名汇总。净增量为新增文件体积加上已有文件的增长量，再扣除删除和缩减的字节数。每项列出增长最多的文件。路径变更按删除和新增计算。

按构建目录相对路径匹配文件，按包名匹配 npm 依赖。`status` 区分新增（`added`）、删除（`removed`）和体积变化（`changed`）。重命名计为删除和新增。空文件的新增或删除仍保留记录。缺少完整清单时省略对应字段。HTML 中向右的条形表示增长，向左表示减少，每张表单独计算比例。

[对比两份已保存的报告](./cli#对比构建结果)可查看文件数、总字节数和各包字节数。每个 `delta` 都等于本次值减去上次值。某次扫描中缺失的包按 0 字节计算。结果同时列出两次扫描的目标版本。

对比使用[基线指纹](./baseline)逐次匹配警告和错误，先配对等级相同的记录。仅本次出现的风险归入 `added`，仅上次出现的风险归入 `resolved`，警告和错误之间的等级变化归入 `changed`，`unchanged` 统计等级相同的匹配次数。提示与风险之间的转换计为新增或已解决。

对比以两份报告中实际保存的诊断条目为准，忽略基线标记和汇总计数。建议使用扫描条件一致且未筛选的 JSON。若仅在本次报告中隐藏存量风险，这些风险可能被列为已解决。若压缩工具改变了匹配片段中的变量名，同一位置可能同时出现一条新增风险和一条已解决风险。

## 读取历史报告 {#schema}

扫描生成的 JSON 和 HTML 内嵌数据带有数字字段 `schemaVersion: 1`。缺少该字段时按旧版报告读取。两种格式要求相同的必填字段。显式版本值仅接受数字 1。基线、SARIF 和各命令的专用 JSON 输出分别使用各自的格式。

配置文件使用的 draft-07 JSON Schema 与扫描报告版本独立。版本 1 允许新增可选字段，读取方应忽略未使用的字段。删除必填字段、改变字段类型、单位或含义时，递增报告版本并同步提供迁移说明和历史样本测试。遇到未知版本时，使用对应版本的读取工具，保留原始报告及其版本号。

`compare` 要求平台相同，目标版本为字符串，报告包含文件数、各包字节数和诊断列表。计数必须为非负安全整数，位置的行号和列号从 1 开始。报告可省略汇总和体积分析，缺少诊断列表会报错。只有两份报告都包含对应的完整清单时，才计算文件或依赖的体积变化。文件清单中的路径和依赖清单中的包名各自必须唯一。比较使用已保存的诊断，建议两次扫描使用相同的显示过滤条件。

`why --from` 和 `graph --from` 只校验版本和引用列表。扫描时通过 `--include-references` 生成引用列表。命令行读取失败时会显示文件路径。

```ts
import { readFileSync } from 'node:fs'
import { analyze, compareReports, parseReportSnapshot } from 'mp-doctor'

const data: unknown = JSON.parse(readFileSync('previous.json', 'utf8'))
const previous = parseReportSnapshot(data)
const diff = compareReports(previous, analyze({ outDir: 'build' }))
console.log(diff.added.length)
```

`mp-doctor` 和 `@mp-doctor/core` 均导出 `parseReportSnapshot(data)` 和 `parseReportReferences(data)`。前者返回比较所需的 `ReportSnapshot`，后者返回引用列表。调用 `writeReport` 时需保留完整的扫描结果。

## 阅读构建趋势报告

各次扫描应保持目标版本、规则、文件范围和报告筛选条件一致。首份报告将可见的错误和警告记为 `initial`。后续报告沿用 `compare` 的指纹规则，与上一次扫描逐项匹配。严重程度变化仍计入 `persistent`。消失的问题记为 `resolved`，显示上次出现的位置。再次出现时记为 `added`。

主包、分包和 npm 依赖表按构建序号列出字节数。横线表示该项不存在，N/A 表示缺少清单。连续三次构建中体积逐次增加才计入连续增长。清单缺失、条目移除、体积持平或减少都会结束该区间。分析文件增长时，每次扫描都需启用 `--include-file-sizes`。依赖及其文件的增长字节数可能重叠。
