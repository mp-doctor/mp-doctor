# @mp-doctor/rules

[English](./README.md) | 简体中文

跨平台的 JavaScript、正则表达式和样式检查。

```sh
pnpm add -D @mp-doctor/rules
```

内置方法规则覆盖 Array、String、Object、Map、Set、Promise 和 RegExp。诊断包含目标浏览器的支持情况及对应的 core-js 模块。例如，`js/array-to-reversed` 检查 `Array.prototype.toReversed`，并跟踪 `es.array.to-reversed` 的加载情况。

可用 `defineSharedRule` 转发共享检查的命中，或在规则的 `create` 中返回 `analyzer: createAnalyzer` 和 `matches` 来筛选命中。直接引用同一个工厂即可共享遍历。

直接调用分析器时，从 `@mp-doctor/rules/analyzers` 导入 `javascript`、`styles`、`exportIndex` 和 `requiredModules`。包根入口保留同名导出，兼容已有代码。

启用 `mp/duplicate-asset` 或 `performance` 预设后，扫描器跨包比较大小相同的资源，跳过空文件和 Source Map。

可单独启用 `mp/unused-asset`、`mp/circular-dependency` 和 `mp/duplicate-dependency`，检查可能未使用的资源、循环依赖和跨包重复的 npm 依赖。三条规则均由 `all` 和 `strict` 预设启用。

`size` 预设通过 `mp/multiple-dependency-versions` 比较产物中的 npm 清单版本。`mp/duplicate-script` 比较脚本内容时忽略末尾独占一行的 Source Map 注释和空注册脚本。可通过 `minBytes` 和 `ignoreRuntime` 排除小文件和运行时脚本。

可按需启用 `mp/unused-page` 和 `mp/unused-style`。前者追踪分享路径和动态路由前缀，允许在 `entries` 中用逗号分隔外部入口。后者识别显式样式隔离、外部样式类和动态类名前缀。

可单独启用 `mp/unused-script`、`mp/deep-dependency`、`mp/large-dependency`、`mp/main-package-dependency`、`mp/duplicate-style`、`mp/duplicate-template` 和 `mp/invalid-source-map`，也可通过 `all` 或 `strict` 启用。移动或删除文件前请核对动态入口和运行时加载方式。

兼容性检查覆盖全局对象、顶层 `await`、动态 `import()`、私有方法、省略参数的 `catch` 和正则表达式内联修饰符。CSS 检查覆盖自定义属性、逻辑属性、粘性定位、滚动吸附、子网格、锚点定位和视图过渡。逻辑属性的简写和长属性分别查询兼容性数据。

`performance`、`all` 和 `strict` 包含四条可选检查。`mp/large-script` 和 `mp/large-style` 分别按原始文件大小检查脚本和样式，默认上限为 500 KiB 和 100 KiB。`mp/large-inline-asset` 在文本产物中按每个 Base64 数据 URL 的编码长度检查，计入填充字符，跳过前缀，默认上限为 10 KiB。三条规则均可通过 `maxBytes` 调整上限。`mp/source-map-in-package` 报告扫描范围内的 `.map` 文件。

[使用文档](https://mp-doctor.ntnyq.dev/zh/developer/create-rule)
