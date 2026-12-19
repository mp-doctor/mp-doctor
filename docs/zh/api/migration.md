# 公开 API 与类型迁移

## 选择规则上下文

文本规则接收单个文件并返回匹配结果。插件规则在每次扫描时创建一组钩子，在钩子执行期间上报匹配结果。显式标注回调参数时，使用 `import type` 导入类型。

```ts
import type {
  CustomRuleContext,
  PluginRuleContext,
  RuleHooks,
} from '@mp-doctor/rule-sdk'

export function check({ code }: CustomRuleContext) {
  const offset = code.indexOf('debugger')
  return offset < 0 ? [] : [{ offset }]
}

export function create(
  context: PluginRuleContext<{ marker: string }>,
): RuleHooks {
  return {
    script(file) {
      const offset = file.code.indexOf(context.options.marker)
      if (offset >= 0) context.report({ offset })
    },
  }
}
```

将 `check` 用于 `customRules[]`。将 `create` 用于插件规则，并为规则声明和校验字符串选项 `marker`。两种规则的偏移量均从零开始，单位为 UTF-16 码元。

多个规则需要共享语法分析时，将 `RuleHooks.analyzer` 设为 `AnalyzerFactory`。每次扫描只初始化一次同一个工厂函数。工厂返回的同步函数 `FileAnalyzer` 访问解析成功且符合可选字段 `kinds` 的文件，通过 `MatchEmitter` 上报匹配结果，通过 `DependencyHandler` 记录静态引用。平台集成可通过 `PlatformContext.referenceAnalyzer` 提供工厂函数。单条规则通常直接使用文件钩子。

## 待移除的旧类型

迁移时保留原有导入路径。下表中的别名继续可用，具体移除时间将在确定破坏性变更版本后公布。

| 导入路径                        | 旧类型                     | 推荐类型                                                   |
| ------------------------------- | -------------------------- | ---------------------------------------------------------- |
| `mp-doctor`、`@mp-doctor/types` | `RuleContext`              | `CustomRuleContext`                                        |
| `@mp-doctor/rule-sdk`           | `RuleContext<T>`           | `PluginRuleContext<T>`                                     |
| 以上三个包                      | `SharedAnalyzer`           | `AnalyzerFactory`                                          |
| `mp-doctor`、`@mp-doctor/types` | `Reporter`、`Emit`、`Link` | 依次为 `ReportFormat`、`MatchEmitter`、`DependencyHandler` |

## 公开入口

每个包均导出根入口和 `/package.json`。通过包名导入下列 API。各构建工具子路径默认导出插件工厂函数。

| 包名                                                      | 主要 API 与子路径                                                                                                                       |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `mp-doctor`                                               | `defineConfig`、`resolveConfig`、`analyze`、`run`、批量扫描、报告与引用图工具、`platforms`、`MpDoctor`、公开类型及下列七个构建工具入口  |
| `@mp-doctor/types`                                        | 配置、规则、平台、报告和构建类型                                                                                                        |
| `@mp-doctor/rule-sdk`                                     | `defineRule`、`defineRuleOptions`、`definePlugin`、`definePreset`、引用图工具、规则测试入口 `/testing`、扫描会话和解析器入口 `/runtime` |
| `@mp-doctor/rules`                                        | `rules`、`createAnalyzer`、`defineSharedRule`、脚本和样式分析入口 `/analyzers`                                                          |
| `@mp-doctor/presets`                                      | `createPresets`                                                                                                                         |
| `@mp-doctor/core`                                         | 扫描、增量分析、平台和配置解析、报告解析、比较与趋势分析、引用图                                                                        |
| `@mp-doctor/platforms`                                    | 内置平台注册表 `platforms`                                                                                                              |
| `@mp-doctor/platform-{wechat,douyin,alipay,qq,baidu,xhs}` | 六个独立包，各自提供适配器的默认导出、具名导出及 `rules`                                                                                |
| `@mp-doctor/cli`                                          | `runCli`                                                                                                                                |
| `@mp-doctor/reporter`                                     | `writeReport`、`formatComparison`、`formatTrend`                                                                                        |
| `@mp-doctor/unplugin`                                     | `MpDoctor`、`createMpDoctor`、`/vite`、`/rollup`、`/rolldown`、`/webpack`、`/rspack`、`/esbuild`、`/bun`                                |

JSON 格式兼容策略见[读取历史报告](../guide/reports#schema)。

## 1.x 兼容性约定

所有 ESM 包使用相同版本。通过上表列出的入口导入，接口使用 `import type`。构建目录 `dist` 的文件布局、工作区内部工具、控制台文案和 HTML 结构可能调整。

| 接口       | 兼容性约定                                                                                                              |
| ---------- | ----------------------------------------------------------------------------------------------------------------------- |
| Node.js    | `analyze` 同步返回报告，`run` 还会按配置写入报告。比较历史报告或分析趋势前，使用 `parseReportSnapshot` 读取数据。       |
| 规则 SDK   | 文件钩子同步执行。匹配偏移量从 0 开始，按 UTF-16 码元计数。报告行列号从 1 开始。保持规则 ID 稳定，便于沿用配置和基线。  |
| 平台适配器 | 保持平台唯一名称、目标版本键和默认构建目录稳定。`setup` 返回本次扫描使用的钩子。启用增量复用前，声明所有隐式文件依赖。  |
| CLI        | 脚本可依赖[退出码](../guide/baseline)和文档列出的参数。程序读取 JSON 输出，通过 `mp-doctor print-config` 核对生效配置。 |

移除入口、要求调用方传入新的必填参数、改变字段含义或停止支持某个 Node.js 主版本时，需要升级主版本。次版本可新增可选字段、规则和适配器。缺陷修复与兼容性数据更新可能改变诊断结果。更新基线前，用新旧版本扫描同一份构建产物并比较结果。

## 升级常见问题

**编辑器为何不识别新选项？** 使用项目安装的 CLI 和当前平台重新生成 draft-07 配置 Schema，再校验配置。

```sh
pnpm exec mp-doctor schema --platform mp-weixin > mp-doctor.schema.json
pnpm exec mp-doctor validate
pnpm exec mp-doctor print-config
```

**为何缺少文件体积变化？** 两次扫描都要启用 `--include-file-sizes`。缺少文件清单时无法计算差值。历史报告缺少构建标签时，使用 `trend` 按输入顺序分析。

**升级后 CI 为何失败？** 先查看[退出码](../guide/baseline)，再比较目标版本、预设和阈值。默认扫描平台为 `mp-weixin`，目录为 `dist/build/mp-weixin`，输出到控制台，失败阈值为 `failOn: 'error'`。使用 `--fail-on warn` 可将新增警告纳入失败条件。
