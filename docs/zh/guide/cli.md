# 命令行

默认扫描 `dist/build/mp-weixin`，可用第一个位置参数指定其他目录。通过 `-c` 或 `--config` 指定配置文件。命令行显式传入的参数逐项覆盖配置。

```sh
pnpm exec mp-doctor --help
pnpm exec mp-doctor --platform mp-weixin --ios 15.0 --chrome 80 --wechat 2.30.0 -r console,json,html
pnpm exec mp-doctor --platform mp-toutiao --douyin 2.30.0 -r json
pnpm exec mp-doctor --platform mp-alipay --alipay 2.7.0 -r json
pnpm exec mp-doctor --platform mp-qq --qq 1.14.0 -r json
pnpm exec mp-doctor --platform mp-baidu --baidu 3.60.2 -r json
pnpm exec mp-doctor --platform mp-xhs --xhs 3.148.0 -r json
pnpm exec mp-doctor platforms
pnpm exec mp-doctor explain mp/large-script
pnpm exec mp-doctor size dist/build/mp-weixin --json --include-file-sizes --include-references
pnpm exec mp-doctor --target wechatBaseLibrary=2.30.0 --baseline mp-doctor.baseline.json --new-only
pnpm exec mp-doctor rules wechat/package-size
pnpm exec mp-doctor presets
pnpm exec mp-doctor print-config
pnpm exec mp-doctor validate
pnpm exec mp-doctor prompt rule --name no-test-domain --description 'Detect staging URLs'
pnpm exec mp-doctor prompt plugin --output prompts/plugin.md
```

`rules` 输出按规则标识索引的 JSON。指定标识后只返回该条规则的 `meta`、`acceptsOptions`、可用的 `optionSchema` 和 `defaultOptions`、配置示例 `example` 以及启用它的 `presets`。例如，微信包体积规则的示例上限为 2 MiB，默认参数为空对象。使用 `print-config` 查看当前项目的实际配置。

用 `platforms` 列出内置平台和项目注册的平台，星号标出当前平台。`explain <ID>` 展示规则说明、默认等级、预设、修复建议及配置示例。两个命令均可在构建前使用。

扫描、批量扫描和 `size` 均支持 `--include-file-sizes` 和 `--include-references`。前者列出所有文件的体积，后者附加主包文件来源和跨包引用汇总。

`size [outDir]` 按包展示字节数、预算、npm 依赖体积排行、最大的十个文件和重复资源。该命令只做查询，超出预算时也返回 0，不写入基线或报告。`size` 和 `platforms` 都支持 `--json`。

单次和批量扫描均支持重复传入 `--target key=version`。键名可用 `ios`、`chrome` 或适配器的 `target`，例如 `demoBaseLibrary`。同名参数取最后一次，`--ios` 等专用参数优先。`--new-only` 隐藏基线已有的诊断，保留完整汇总和失败判定。

`init` 新建配置文件。`rules` 接受可选的规则 ID。`presets`、`print-config` 和 `validate` 加载配置，无需扫描产物。提示词根据本地安装的版本和类型生成，可重定向标准输出或通过 `--output` 创建新文件。

`--report-dir` 指定报告目录。`-r` 支持重复传入或逗号分隔。重定向时默认输出纯文本，`--color` 和 `--no-color` 控制颜色。退出码见[基线与 CI](./baseline)。

扫描、`rules`、`presets`、`print-config`、`validate` 和 `prompt` 都支持 `--platform` 和 `--config`。命令行平台优先于配置中的 `platform`。切换平台时，目标版本、规则和预设也须适用于新平台。参阅[平台注册示例](../developer/platform)。

## 初始化、环境检查和依赖图导出

```sh
pnpm exec mp-doctor init --json --platform mp-qq --out-dir dist/build/mp-qq
pnpm exec mp-doctor doctor --json
pnpm exec mp-doctor graph --json > graph.json
pnpm exec mp-doctor graph --from graph.json > graph.dot
```

默认的 `init` 生成 TypeScript 配置，支持 `--platform` 和 `--out-dir`。已有配置时停止写入。

`doctor [outDir]` 检查配置、构建目录、`app.json` 及宿主规则和 API 版本表。全部通过时退出码为 0，构建或平台数据异常为 1，配置错误为 2。可加 `--json` 读取各项结果。

`graph [outDir]` 默认向标准输出写入 Graphviz DOT，保留重复引用、类型和偏移量。加 `--json` 导出含 `references` 的 JSON。通过 `--from` 读取已有引用数据时跳过项目配置和构建目录。

使用 `init --json --platform mp-qq` 生成 `mp-doctor.config.json` 和本地 `mp-doctor.schema.json`。编辑器按所选平台提示目标版本字段、预设、规则和选项。切换平台或升级后，运行 `mp-doctor schema --platform mp-qq > mp-doctor.schema.json` 更新提示，并同步修改配置中的 `platform`。需要插件、自定义函数或附加适配器时，使用 TypeScript 配置。

## 构建趋势

每次扫描使用单独的报告目录。单次扫描和批量扫描均可设置构建标识。向 `trend` 传入同一平台的至少两份 JSON 报告。命令只读取本地报告，无需加载项目配置。

```sh
pnpm exec mp-doctor dist/build/mp-weixin -r json --include-file-sizes \
  --build-commit abc123 --build-time 2026-06-01T08:00:00Z \
  --build-version 1.10 --report-dir reports/third
pnpm exec mp-doctor trend first.json second.json reports/third/report.json
pnpm exec mp-doctor trend first.json second.json reports/third/report.json --by time --html > trend.html
```

默认的 `--by input` 按文件顺序展示，兼容旧报告。`--by commit` 保留该顺序并显示提交标识。`--by time` 按带时区的 ISO 时间戳先后排序。`--by version` 使用自然排序，1.9 排在 1.10 前。相同值保留输入顺序。每份报告都需要包含所选字段。`--json` 输出结构化历史数据，`--html` 输出可搜索的离线网页，两者互斥。

## 对比构建结果

将同一平台的两次扫描保存为 JSON，按时间先后传入报告路径。

```sh
pnpm exec mp-doctor build/old -r json --include-file-sizes --report-dir reports/old
pnpm exec mp-doctor build/new -r json --include-file-sizes --report-dir reports/new
pnpm exec mp-doctor compare reports/old/report.json reports/new/report.json
pnpm exec mp-doctor compare reports/old/report.json reports/new/report.json --html > comparison.html
```

可用 `--json` 输出结构化差异。命令只读取指定的两个文件。未设置阈值时，对比成功的退出码为 0，包括发现新增风险的情况。匹配及筛选方式见[报告对比](./reports#报告对比)。

使用 `--markdown` 生成 [GitHub Actions 任务摘要](./baseline#github-actions-报告对比)。`--markdown`、`--html` 和 `--json` 三选一。Markdown 每张表最多显示 50 行，超限项排在前面。计算阈值后，JSON 包含 `checks` 数组。

| 参数                      | 检查项                         |
| ------------------------- | ------------------------------ |
| `--max-new-errors`        | 新增错误数                     |
| `--max-new-warnings`      | 新增警告数                     |
| `--max-main-growth`       | 主包体积增量                   |
| `--max-subpackage-growth` | 每个分包的体积增量，逐包判断   |
| `--max-file-growth`       | 按产物相对路径分别限制文件增量 |
| `--max-dependency-growth` | 按 npm 包名分别限制依赖增量    |
| `--max-total-growth`      | 所有包的总体积增量             |

数量阈值为非负整数。严重程度变化归入 `changed`，不计入新增数量。体积支持字节数、`20KB`、`0.5MiB`、`1GB` 等二进制单位，1 KB 按 1,024 字节计算。绝对值须对应整数字节。百分比（如 `2.5%`）以对应项的上次体积为基数，允许增量向下取整到字节。新增分包的基数为零，使用百分比时任何正增长均超限。等于阈值时通过，任一项超限时输出结果并返回 1，阈值或报告无效时返回 2。

分包、文件和依赖阈值可重复指定。单独的数值适用于该类所有条目，`名称=阈值` 覆盖同类默认值。只给名称时仅检查精确匹配的条目。按最后一个等号分隔名称和阈值。重复设置同一名称或默认值返回 2。新增条目的旧体积为零。文件检查要求两次扫描都传入 `--include-file-sizes`，依赖检查要求两份报告都有 `sizeAnalysis.dependencies`。缺少相应清单返回 2。

```sh
pnpm exec mp-doctor compare previous.json current.json --markdown \
  --max-file-growth 32KiB --max-file-growth 'common/vendor.js=8KiB' \
  --max-dependency-growth 5% --max-dependency-growth '@demo/ui=16KiB' \
  --max-subpackage-growth 'shop=2%'
```

## 查询引用链

```sh
pnpm exec mp-doctor why common/vendor.js dist/build/mp-weixin
pnpm exec mp-doctor -r json --include-references
pnpm exec mp-doctor why common/vendor.js --from reports/mp-doctor/report.json --json
```

目标文件使用相对于构建目录的路径。直接查询产物时支持 `--platform` 和 `--config`，自动采集静态引用，跳过基线读写和报告写入。使用 `--from` 时只读取指定的 JSON 报告，报告须包含 `references`。

箭头标明引用类型和引用位置，偏移量按 UTF-16 码元从 0 开始计算。查询沿引用关系向上追溯，直到遇到没有上游引用的文件、循环引用或深度上限。使用 `--limit` 限制路径数（默认 50 条），使用 `--max-depth` 限制每条路径的引用次数（默认 100 次）。空结果表示依赖图中没有指向该路径的静态引用。

## 多平台批量扫描

```sh
pnpm exec mp-doctor batch mp-weixin mp-toutiao mp-alipay mp-qq mp-baidu mp-xhs -r console,json
pnpm exec mp-doctor batch mp-weixin mp-alipay --out-dir 'build/{platform}' --wechat 2.30.0 --alipay 2.7.0 -r json --report-dir reports
```

每个平台只能指定一次。默认使用各适配器的构建目录。通过 `outDir` 或 `--out-dir` 指定构建目录时，`{platform}` 会替换为平台标识，固定路径则供所有平台共用。报告默认写入 `reports/mp-doctor/{platform}`。指定的报告目录缺少占位符时，CLI 会追加平台子目录。

浏览器目标、预设和规则配置共用，各基础库版本仅传给对应平台。各平台需要不同规则时可用 [runBatch](../api/#批量扫描)。批量扫描按参数顺序执行，支持[共享基线](./baseline)。任一平台达到失败阈值时，CLI 完成其余扫描后以退出码 1 结束。输入错误和扫描异常均会中止批量扫描，退出码分别为 2 和 3。
