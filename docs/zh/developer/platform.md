# 平台适配器

主包内置微信小程序 `mp-weixin`、[抖音小程序](../platforms/douyin) `mp-toutiao`、[支付宝小程序](../platforms/alipay) `mp-alipay`、[QQ 小程序](../platforms/qq) `mp-qq`、[百度智能小程序](../platforms/baidu) `mp-baidu` 和[小红书小程序](../platforms/xhs) `mp-xhs`，默认使用微信小程序。在 `mp-doctor.config.ts` 的 `platforms` 数组中注册附加适配器，再用 `platform` 选择名称。注册范围仅限当前配置。名称重复、平台未注册或目标版本字段与平台不匹配时，扫描前会报告配置错误。

## 注册示例平台

将下面的配置保存为 `mp-doctor.config.ts`。示例中的 `demo` 用于演示宿主 API 版本检查。

```ts
import { defineConfig } from 'mp-doctor'
import type { PlatformAdapter } from 'mp-doctor'

const demo: PlatformAdapter = {
  name: 'demo',
  defaultOutDir: 'build/demo',
  extensions: { scripts: ['.demo'] },
  target: 'demoBaseLibrary',
  host: {
    global: 'demo',
    versions: { ping: '2.1' },
    rule: 'demo/api',
  },
  rules: {
    'demo/api': {
      meta: {
        name: 'api',
        category: 'compatibility',
        description: 'Demo API',
        suggestion: 'Check the minimum runtime version.',
      },
    },
  },
}

export default defineConfig({
  platforms: [demo],
  platform: 'demo',
  targets: { demoBaseLibrary: '2.0' },
})
```

在 `build/demo/app.demo` 中写入 `demo.ping()`，然后执行以下命令。最低目标版本为 `2.0`，低于接口要求的 `2.1`。报告会在第 1 行第 6 列给出 `demo/api` 警告。

```sh
pnpm exec mp-doctor validate --platform demo
pnpm exec mp-doctor rules demo/api --platform demo
pnpm exec mp-doctor --platform demo -r console,json
```

通过 `host.globalVersions` 指定逻辑层全局对象的可用性。例如，`{ fetch: '2.10', document: false }` 表示 `fetch` 从基础库 2.10 起可用，`document` 在所有版本中均不可用。缺少最低版本对应的扫描目标时，`fetch` 的状态为 `unknown`。省略缺少可靠数据的全局对象。

### 内置平台的全局 API

六个适配器按原生小程序逻辑层检查 `window`、`document`、`navigator` 和 `localStorage`。这些浏览器对象的支持状态为 `unsupported`，最低版本为 `null`。检查跳过局部同名变量，默认将 `typeof` 探测标为 `info`。模板中的 `<navigator>` 组件独立检查。

[百度](https://smartprogram.baidu.com/docs/develop/framework/devjs/)明确列出上述四个对象。其余平台依据各自的逻辑层和浏览器环境限制归类，参见[微信](https://developers.weixin.qq.com/miniprogram/dev/framework/quickstart/)、[抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/tutorial/miniapp-framework/introduction)、[支付宝](https://opendocs.alipay.com/mini/framework/overview)、[QQ](https://q.qq.com/wiki/develop/miniprogram/frame/logic/) 和[小红书](https://miniapp.xiaohongshu.com/doc/DC026595)。

微信还将原生 `fetch` 标记为 `unsupported`，可用 [`wx.request`](https://developers.weixin.qq.com/miniprogram/dev/api/network/request/wx.request.html) 或 [Fetch 兼容实现](https://github.com/baoxingzeng/miniprogram-fetch-stream)。其他平台的 `fetch` 以及六个平台的 `TextEncoder`、`TextDecoder`、`AbortController`、`URL` 和 `structuredClone` 可通过[真机采样](./runtime-probe)补充指定基础库版本的支持状态。缺少一致的双端样本时保留 `unknown`。

直接调用下列全局函数时，平台的 `api-version` 规则会比较基础库版本。表中版本仅用于检查插件接口的版本要求。`requireMiniProgram()` 在插件内使用。启用 `ignoreGuarded` 后，规则跳过受保护的函数调用。

| 平台与来源                                                                                                         | 全局函数                        | 最低基础库版本 |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------- | -------------- |
| [微信](https://developers.weixin.qq.com/miniprogram/dev/framework/plugin/)                                         | `requirePlugin`                 | `1.9.6`        |
| [微信](https://developers.weixin.qq.com/miniprogram/dev/reference/api/requireMiniProgram.html)                     | `requireMiniProgram`            | `2.11.1`       |
| [支付宝](https://opendocs.alipay.com/mini/plugin/plugin-usage)                                                     | `requirePlugin`                 | `1.22.4`       |
| [支付宝](https://opendocs.alipay.com/mini/plugin/plugin-usage)                                                     | `requireMiniProgram`            | `2.7.7`        |
| [抖音](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/industry-plugin/industry-plugin-use) | `requirePlugin`, `importPlugin` | `3.49.0`       |

## 复用配置

CLI 自动读取配置文件。Node.js API 和构建插件接收显式传入的同一份配置。

```ts
import { analyze, resolveConfig, run } from 'mp-doctor'
import doctor from 'mp-doctor/vite'
import config from './mp-doctor.config.ts'

const { adapter } = resolveConfig(config)
const report = analyze(config)
console.log(adapter.name, report.platform)
run({ ...config, reports: ['json'] })
export default { plugins: [doctor(config)] }
```

扫描使用所选平台的扩展名、宿主 API、规则和预设。目录优先级从高到低为显式指定的产物目录、构建器输出目录、适配器的 `defaultOutDir`。项目配置中可同时指定 `ios`、`chrome` 和当前适配器的 `target` 字段。

在 `host` 中可用 `probe` 声明能力判断方法。同步的 `setup` 钩子接收文件索引、文本读取方法和目标版本。返回的 `owner`、`resolve` 和 `check` 处理分包与引用，`inspect` 和 `selector` 检查文件及选择器，`end` 执行项目级检查。将可变状态保存在 `setup` 内。

在 `setup` 返回的钩子中提供 `canReferencePackage(from, to)`，判断来源包是否可加载目标包的文件。两个参数均为包根目录，空字符串表示主包。体积分析用此方法检查迁移后的引用和资源共享范围。省略此方法时，迁移需要人工复核，重复资源仅在同一包内合并。

通过 `hostCall(file, method, call, emit)` 复用 JavaScript 遍历，检查对 `host.global` 的直接方法调用和别名调用。钩子接收解码后的方法名和原始 Yuku 调用表达式，方法可以未列入 `host.versions`。分析器会跳过局部变量遮蔽宿主对象的调用和动态方法名。请保持语法树只读，并同步调用 `emit` 以保留执行阶段。

扫描器追踪稳定的变量别名、解构声明、未初始化变量的单次无条件赋值和部分函数返回值。对 `(0, wx.getWindowInfo)()` 这类调用，诊断指向被调用的属性名。Promise 回调和多条返回路径中的所有可能成功结果须指向同一来源。例如，`Promise.race([wx, other])` 的接收对象来源不明确，扫描器会跳过该调用。扫描器识别 `Object.assign`、部分 Babel 和 SWC 运行时辅助函数导入及 esbuild 的属性复制循环，跳过覆盖关系不明确的属性。

当分析器从 `host.instanceVersions` 解析出实例方法后，会同步调用 `instanceCall(method, offset, emit)`。例如，`method` 为 `request().onChunkReceived`，`offset` 指向调用处的方法名或别名。

在 `setup` 中通过 `context.events` 查看启用规则订阅的事件标识。规则换名注册后仍使用原事件标识。返回 `inspectKinds: ['json', 'template']` 可将 `inspect` 限定在这两类文件。省略时检查所有解析成功的文件。需要静态引用时提供 `check`，需要选择器检查时提供 `selector`。仅统计体积时仍需通过 `owner` 确定分包归属。

通过 `context.isRuleEnabled?.(id, file)` 查询指定文件是否已启用处理同一诊断的规则。`file` 使用相对于构建目录的路径。查询结果包含按文件覆盖的配置，忽略策略在此后生效。手动创建上下文时可省略该方法。

上例只登记元数据，扫描器会自动订阅与规则标识相同的事件。新适配器可使用 `@mp-doctor/rules` 的 `defineSharedRule('demo/api', { meta })` 显式声明订阅，再通过 [规则测试工具](./create-rule.md) 独立测试。提供 `create` 的规则自行声明钩子与事件订阅。

## 增量扫描

从 `@mp-doctor/core` 调用一次 `createIncrementalAnalyzer(adapter)`，在后续构建中复用返回的函数。构建插件会自动复用该函数。平台适配器默认执行全量扫描。

仅在跳过文件钩子不会影响其他检查时，才通过 `cacheDependencies(filename, kind)` 声明该文件的隐式依赖。返回相对于产物目录的路径数组，返回 `undefined` 时每轮都会检查该文件。扫描器自动跟踪文件本身和相邻或显式引用的 Source Map。分析文件时，对每个动态依赖调用 `context.dependOn?.(path)`，包括可能改变解析结果的缺失路径。如果新增文件可能影响当前结果，且无法预先确定文件路径，可在分析时调用 `context.skipFileCache?.()` 跳过当前文件的结果缓存。其他文件仍可复用缓存。负责维护共享状态的钩子应在每轮扫描中执行。

## 自定义入口

`@mp-doctor/core` 的 `analyze`、`resolveConfig` 和 `resolvePlatform` 接受单个适配器或非空平台列表作为首个参数。独立包的 `runCli([demo])` 和 `createMpDoctor([demo])` 分别来自 `@mp-doctor/cli` 和 `@mp-doctor/unplugin`。列表首项是该入口的默认平台，项目可通过 `platforms` 追加其他适配器。每个名称只注册一次。

## 兼容性数据检查

运行平台更新脚本后，用 `pnpm compat:diff` 对照当前提交检查新增、删除和版本变化。核对来源后运行 `pnpm compat:update` 更新 `scripts/compatibility.json` 中的来源、数据变更日期（UTC）、数量和摘要。CI 通过 `pnpm compat:check` 离线校验清单。两条清单命令都将逐项结果写入 `output/compatibility.json`。

`scripts/catalog.json` 保存已核对的目录快照。微信和抖音更新脚本同步刷新可识别的方法名。支付宝、QQ 和百度分别按官方 Markdown 文件名、API 索引链接和导航数据中的宿主名称维护快照。小红书只使用选定文章，版本缺口记为 `null`。`missingVersion` 列出目录中未进入本地最低版本表的名称，包含从首版开始支持的条目。

注册表测试逐项检查版本表中的调用、诊断位置及同名局部变量。`missingExample` 另行统计平台测试文件中缺少字面调用示例的条目，别名和动态生成的用例不计入该统计。
