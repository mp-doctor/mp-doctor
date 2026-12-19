# @mp-doctor/rule-sdk

[English](./README.md) | 简体中文

用于编写和测试官方规则、第三方规则、插件及预设。

```sh
pnpm add -D @mp-doctor/rule-sdk
```

使用 `defineRule` 声明同步钩子。通过 `@mp-doctor/rule-sdk/testing` 的 `createRuleTester(adapter, targets)` 测试同一份规则定义，使用 `files` 提供额外产物。

将 `...defineRuleOptions(fields)` 展开到规则定义中，复用字段声明生成默认值、运行时校验和 TypeScript 参数类型。`mp-doctor rules <ID>` 会显示字段说明、约束和配置示例。

规则的 `create` 参数使用 `PluginRuleContext`，文本规则的 `check` 参数使用 `CustomRuleContext`。SDK 的 `RuleContext` 仍指向 `PluginRuleContext`。`AnalyzerFactory` 在每次扫描时创建 `FileAnalyzer`。扫描会话和解析工具由 `@mp-doctor/rule-sdk/runtime` 导出。

在 `references(graph)` 中通过 `graph.incoming` 和 `graph.outgoing` 查询依赖关系。该钩子在 `end()` 前执行。内存测试需要解析脚本或样式引用时，在规则中注册来自 `@mp-doctor/rules` 的 `analyzer: createAnalyzer`。

通过 `findReferenceChains(graph, file, { limit: 10 })` 查询最多十条引用链。每条路径保留各次引用的偏移量和停止追溯的原因。

项目级钩子可以用 `report({ file, offset, relatedLocations })` 指定构建目录中的文件。每个位置的偏移量都从去掉 BOM 后的文件开头按 UTF-16 码元计数，二进制资源使用零。文件钩子的主位置固定在当前文件。`createRuleTester` 可在 `errors` 中按 `relatedLocations` 的 `file`、`line`、`column` 和 `message` 断言关联位置。

[公开入口与类型迁移](https://mp-doctor.ntnyq.dev/zh/api/migration)

[使用文档](https://mp-doctor.ntnyq.dev/zh/developer/create-rule)
