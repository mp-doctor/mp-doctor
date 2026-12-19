# 开发规则

执行 `pnpm add -D @mp-doctor/rule-sdk`。在配置文件旁创建 `marker.ts`。

```ts
import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'

export default defineRule({
  meta: {
    name: 'no-marker',
    description: 'Debug marker',
    category: 'quality',
    suggestion: 'Remove the marker before publishing.',
    messages: { found: 'Unexpected {{marker}}' },
  },
  ...defineRuleOptions({
    marker: {
      type: 'string',
      description: 'Debug marker to flag.',
      minLength: 1,
      default: '__DEBUG__',
      example: 'TODO',
    },
  }),
  create({ options, report }) {
    return {
      script(file) {
        const { marker } = options
        const offset = file.code.indexOf(marker)
        if (offset >= 0) {
          report({ offset, messageId: 'found', data: { marker } })
        }
      },
    }
  },
})
```

官方规则与插件规则都必须提供 `create`。每轮扫描只为启用的规则创建实例，先执行 `start`。处理每个文件时，先调用 `beforeFile` 检查原文，再按需解析文件并分发共享分析器和平台的命中，随后调用 `file` 和对应的 `script`、`style`、`template`、`json` 或 `asset`。请将共享的 `file.ast` 视为只读数据。二进制资源提供字节数，文本为空。

扫描结束后，`package({ name, size, maxPackageBytes })` 按包接收总字节数和项目上限，最后执行 `end`。省略 `file` 时，分包诊断使用分包根目录，主包和项目级诊断使用 `.`，偏移量为零。

项目级钩子可以用 `report({ file, offset, relatedLocations })` 指定构建目录中的文件。每个位置的偏移量都从去掉 BOM 后的文件开头按 UTF-16 码元计数，二进制资源使用零。文件钩子的主位置固定在当前文件。`createRuleTester` 可在 `errors` 中按 `relatedLocations` 的 `file`、`line`、`column` 和 `message` 断言关联位置。

```ts
import type { RuleHooks, RuleReportHandler } from '@mp-doctor/rule-sdk'

function checkImports(report: RuleReportHandler): RuleHooks {
  return {
    references(graph) {
      for (const edge of graph.incoming.get('lib.js') ?? []) {
        report({
          file: edge.from,
          offset: edge.offset,
          relatedLocations: [
            { file: edge.to, offset: 0, message: 'Imported module' },
          ],
        })
      }
    },
  }
}
```

所有钩子都必须同步执行。请在钩子返回前调用 `report`。返回 Promise 会中止扫描。脚本或样式解析失败时，`file.ast` 为 `undefined`，钩子仍可检查 `file.code`。扫描和单条规则测试都会调用 `shouldReport(options, guarded)`，返回 `false` 时忽略该条诊断。

`defineRuleOptions` 从字段声明生成默认值和校验器。SDK 支持 `boolean`、`string`、`integer` 和 `number`。字符串可设置 `minLength`，数值可设置包含端点的 `minimum` 与 `maximum`，整数必须是安全整数。请用英文填写各字段的 `description` 以及规则的 `meta.description` 和 `meta.suggestion`。规则查询和诊断直接使用这些字段。

配置可以只覆盖部分顶层字段。合并后，带 `default` 的字段在 `create` 中始终有值，其余字段可选。`example` 用于 CLI 查询和文档，扫描时只应用默认值和用户配置。注册插件后，可运行 `mp-doctor rules local/no-marker` 查看结果。

嵌套参数或复杂校验仍可直接使用 `defaultOptions` 或 `validateOptions`。两者都省略时只能配置等级。对象参数按顶层字段合并。仅提供默认值时，SDK 检查对象键和类型。提供校验器时，由校验器检查合并后的完整参数，包括额外字段、数组元素和取值范围。

报告从零开始的 UTF-16 偏移量。分析器负责 Source Map、行列转换、基线和失败判定。在 `mp-doctor.config.ts` 中注册插件。

```ts
import { definePlugin, definePreset } from '@mp-doctor/rule-sdk'
import { defineConfig } from 'mp-doctor'
import marker from './marker.ts'

const local = definePlugin({
  rules: { 'no-marker': marker },
  presets: {
    recommended: definePreset({ rules: { 'local/no-marker': 'warn' } }),
  },
})

export default defineConfig({
  extends: ['recommended', 'local/recommended'],
  plugins: { local },
  rules: { 'local/no-marker': ['warn', { marker: '__DEBUG__' }] },
})
```

## 复用共享遍历

执行 `pnpm add -D @mp-doctor/rules`。下面的规则订阅 JavaScript 分析器发现的 `Intl` 引用，只报告缺少保护条件的调用。即使关闭 `js/no-intl`，插件也能独立运行。报告使用插件注册时的规则标识。

```ts
import { defineRule } from '@mp-doctor/rule-sdk'
import { createAnalyzer } from '@mp-doctor/rules'

export const intl = defineRule({
  meta: {
    name: 'unguarded-intl',
    description: 'Unguarded Intl',
    category: 'compatibility',
    suggestion: 'Check for Intl before use.',
  },
  create({ report }) {
    return {
      analyzer: createAnalyzer,
      matches: {
        'js/no-intl'(match) {
          if (!match.guarded) report(match)
        },
      },
    }
  },
})
```

直接调用分析器时，从 `@mp-doctor/rules/analyzers` 导入 `javascript`、`styles`、`exportIndex` 和 `requiredModules`。包根入口保留同名导出，兼容已有代码。

同一个 `analyzer` 工厂引用在每轮扫描中只初始化一次。所有订阅者复用 Yuku 或 PostCSS 的遍历结果。直接传入 `createAnalyzer` 即可共享官方遍历。只需转发命中时，可用 `defineSharedRule('js/no-intl', { meta })`。自定义工厂 `AnalyzerFactory` 返回文件分析器 `FileAnalyzer`。文件分析器通过 `MatchEmitter` 发送带命名空间的事件，通过 `DependencyHandler` 报告静态引用。文件事件的处理函数接收 `(match, file)`，项目级事件省略 `file`。

扫描器根据启用的钩子和事件订阅选择解析器。只检查原文时使用 `beforeFile`。需要语法树时使用 `script` 等对应的文件钩子。自定义分析器工厂可在返回的函数上声明 `kinds`，例如 `Object.assign(analyzeFile, { kinds: ['script'] as const })`。省略时分析器接收所有解析成功的文件。所有选中文件均计入包体积，包括无需读取内容的文件。

脚本钩子的 `file.ast` 和依赖查询 `parseScript` 返回 Yuku 的 `SourceFile`。解析成功后，可通过 `ast.program` 遍历语法树，通过 `ast.comments` 读取注释。节点的 `start` 和 `end` 是 UTF-16 偏移量。`ast.locate(offset)` 返回从 1 开始的行号和从 0 开始的列号。内置规则先静态判断全局变量和 CommonJS 模块，仅在需要解析绑定或引用时调用 `reanalyze()`，同一文件最多调用一次。

如果分析器保持语法树不变，并按各文件的路径解析依赖，可以在返回的函数上设置 `reuseScriptAst: true`。所有脚本分析器均启用此选项后，扫描器可为连续出现且内容相同的小型脚本复用语法树。脚本访问钩子、平台脚本检查钩子和自定义事件处理函数仍会收到各文件独立的语法树。

对于本地 CommonJS 模块的 `lib.at(0)` 等调用，共享分析器在检查调用方时解析依赖路径。如果本轮会扫描依赖文件，扫描器可在访问依赖时检查导出名称，并在保存诊断前移除匹配模块导出的候选项。自定义事件处理函数和规则过滤函数仍会同步收到已确认的命中。被排除的依赖和可能复用缓存的文件仍按需解析。

## 测试规则

```ts
import { createRuleTester } from '@mp-doctor/rule-sdk/testing'
import marker from './marker.ts'

createRuleTester().run('no-marker', marker, {
  valid: [{ filename: 'app.js', code: 'App({})' }],
  invalid: [
    {
      filename: 'app.js',
      code: '__DEBUG__',
      errors: [{ messageId: 'found', line: 1, column: 1 }],
    },
  ],
})
```

测试工具和扫描器共用规则执行流程。每个用例创建独立的内存项目，主文件与 `files` 中的附加文件按路径排序后一起扫描。用 `errors` 按顺序核对诊断数量和指定字段，例如文件、行列、`feature`、`guarded`、`phase` 或 `minimum`。

通用规则可直接用 `createRuleTester()`。测试平台扩展名、引用、宿主 API 或分包时，传入 `createRuleTester(adapter, targets)`。下例使用 `@mp-doctor/platform-wechat` 的规则和适配器。

```ts
import { wechat, rules } from '@mp-doctor/platform-wechat'
import { createRuleTester } from '@mp-doctor/rule-sdk/testing'

createRuleTester(wechat).run(
  'wechat/missing-reference',
  rules['wechat/missing-reference'],
  {
    valid: [
      {
        filename: 'app.js',
        code: "require('./util')",
        files: { 'util.js': '' },
      },
    ],
    invalid: [
      {
        filename: 'app.js',
        code: "require('./util')",
        errors: [{ file: 'app.js', line: 1, column: 1 }],
      },
    ],
  },
)
```

扫描前执行 `mp-doctor validate`。运行 `mp-doctor prompt rule --name no-marker` 可在本地生成 AI 提示词。发布插件时可采用 `mp-doctor-plugin-<name>` 命名。
