# @mp-doctor/cli

[English](./README.md) | 简体中文

MP Doctor 命令行工具。通过主包安装可执行命令。

```sh
pnpm add -D @mp-doctor/cli
```

使用 `batch` 按平台分别保存报告，使用 `why` 查询产物的静态引用链。保留同一平台两次扫描的 JSON 报告后，可用 `compare` 查看风险和包体积变化。

使用 `--max-new-errors`、`--max-new-warnings`、`--max-main-growth`、`--max-subpackage-growth` 和 `--max-total-growth` 检查两份报告的差异。体积增量支持字节数、二进制单位和百分比。超限返回 1，输入错误返回 2，扫描异常返回 3。

运行 `size` 可按体积降序查看 npm 依赖，`size --json` 在 `sizeAnalysis.dependencies` 中返回各包的字节数。

使用 `init --json --platform mp-qq` 生成 `mp-doctor.config.json` 和本地 `mp-doctor.schema.json`。编辑器按所选平台提示目标版本字段、预设、规则和选项。切换平台或升级后，运行 `mp-doctor schema --platform mp-qq > mp-doctor.schema.json` 更新提示，并同步修改配置中的 `platform`。需要插件、自定义函数或附加适配器时，使用 TypeScript 配置。

默认的 `init` 生成 TypeScript 配置，支持 `--platform` 和 `--out-dir`。已有配置时停止写入。

`doctor [outDir]` 检查配置、构建目录、`app.json` 及宿主规则和 API 版本表。全部通过时退出码为 0，构建或平台数据异常为 1，配置错误为 2。可加 `--json` 读取各项结果。

`graph [outDir]` 默认向标准输出写入 Graphviz DOT，保留重复引用、类型和偏移量。加 `--json` 导出含 `references` 的 JSON。通过 `--from` 读取已有引用数据时跳过项目配置和构建目录。

```sh
pnpm exec mp-doctor doctor dist/build/mp-weixin
pnpm exec mp-doctor graph dist/build/mp-weixin > graph.dot
pnpm exec mp-doctor platforms
pnpm exec mp-doctor explain mp/large-script
pnpm exec mp-doctor size dist/build/mp-weixin --json --include-file-sizes --include-references
pnpm exec mp-doctor dist/build/mp-weixin -r html --include-file-sizes --include-references
pnpm exec mp-doctor batch mp-weixin mp-toutiao mp-alipay mp-qq mp-baidu mp-xhs -r json --include-references
pnpm exec mp-doctor why common/vendor.js --from reports/mp-doctor/mp-weixin/report.json
pnpm exec mp-doctor compare previous.json reports/mp-doctor/mp-weixin/report.json

pnpm exec mp-doctor compare previous.json current.json --max-new-errors 0 --max-total-growth 5% --markdown
pnpm exec mp-doctor trend previous.json current.json latest.json --html > trend.html
```

[CI 接入指南](https://mp-doctor.ntnyq.dev/zh/guide/baseline)提供 GitHub Actions 可复用工作流和 GitLab CI 示例。使用 `--max-file-growth`、`--max-dependency-growth` 和 `--max-subpackage-growth` 指定默认值或 `名称=阈值`。文件阈值要求两次扫描均启用 `--include-file-sizes`。

扫描 JSON 使用 `schemaVersion: 1`，支持读取无版本标记的旧报告。详见[报告兼容策略](https://mp-doctor.ntnyq.dev/zh/guide/reports#schema)。

[使用文档](https://mp-doctor.ntnyq.dev/zh/)
