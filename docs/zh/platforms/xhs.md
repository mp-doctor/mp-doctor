# 小红书小程序

在 CLI、Node.js API 或构建插件中选择 `mp-xhs`。默认扫描 `dist/build/mp-xhs`。如需指定其他目录，可传入 CLI 的第一个位置参数或设置 `outDir`。

```sh
pnpm exec mp-doctor --platform mp-xhs --xhs 3.148.0
pnpm exec mp-doctor rules xhs/api-version --platform mp-xhs
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-xhs',
  targets: { xhsBaseLibrary: '3.148.0', ios: '15', chrome: '90' },
  rules: { 'xhs/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## 检查范围

默认预设对 JavaScript、SJS 和 CSS 执行通用检查，并启用以下平台规则。如需单独检查小红书平台规则，可使用 `xhs/recommended` 或 `xhs/strict`。

| 规则                                                          | 检查内容                                                                                                         |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| [xhs/api-version](../rules/xhs/api-version)                   | 检查全局对象 `xhs` 的方法以及文件管理器和网络请求任务的实例方法。设置 `ignoreGuarded` 可跳过已有保护条件的调用。 |
| [xhs/component-version](../rules/xhs/component-version)       | 检查 XHSML 内置组件，跳过全局或局部声明的同名自定义组件。                                                        |
| [xhs/missing-reference](../rules/xhs/missing-reference)       | 检查已注册页面的脚本和模板、组件脚本、本地导入、模板引用、SJS 和图片路径。                                       |
| [xhs/cross-package](../rules/xhs/cross-package)               | 检查静态引用是否符合主包、普通分包和独立分包的引用限制。                                                         |
| [xhs/duplicate-page](../rules/xhs/duplicate-page)             | 检查主包和分包中规范化后重复的页面路径。                                                                         |
| [xhs/invalid-tabbar](../rules/xhs/invalid-tabbar)             | 检查 `tabBar.list` 中的 `pagePath` 和本地图标 `iconPath`、`selectedIconPath`。                                   |
| [xhs/unregistered-page](../rules/xhs/unregistered-page)       | 检查全局 `xhs` 导航调用和内置 `navigator` 的静态目标是否已注册。                                                 |
| [xhs/invalid-tabbar-route](../rules/xhs/invalid-tabbar-route) | 检查标签栏页面与普通页面的跳转方式。                                                                             |
| [xhs/invalid-component](../rules/xhs/invalid-component)       | 检查本地组件的 `.js`、`.json`、`.xhsml` 文件及 `"component": true`。                                             |
| [xhs/package-size](../rules/xhs/package-size)                 | 按包汇总参与扫描的文件原始字节数。上限优先使用 `maxBytes`，其次使用 `maxPackageBytes`，两者都省略时只统计体积。  |

扫描器解析 [XHSML 模板引用](https://miniapp.xiaohongshu.com/doc/DC528327)中的 `import` 和 `include`、[SJS 模块](https://miniapp.xiaohongshu.com/doc/DC525368)的 `<sjs src="./util.sjs"/>` 以及本地图片。相对跳转地址按已注册页面所在目录解析，跳过动态地址和外部链接。启用 `reportOptions.includeReferences` 可将已解析的静态引用写入 JSON 报告。

[普通分包](https://miniapp.xiaohongshu.com/doc/DC823161)可以引用主包文件，[独立分包](https://miniapp.xiaohongshu.com/doc/DC957853)需要在包内提供依赖。主包引用分包或分包间相互引用会触发 `xhs/cross-package`。

## 兼容性数据

扫描器使用随包发布的离线版本表。将 `xhsBaseLibrary` 设为项目支持的最低基础库版本。例如，目标为 `3.148.0` 时，[xhs.createInnerAudioContext](https://miniapp.xiaohongshu.com/doc/DC906776) 已受支持，[xhs.getRecorderManager](https://miniapp.xiaohongshu.com/doc/DC940547) 要求 `3.151.0`，会触发兼容性警告。省略目标版本时，已收录功能的状态为 `unknown`。扫描器跳过未收录的功能。

离线表收录了 12 个全局方法、25 个文件管理器方法、5 个网络请求任务方法，以及 8 个组件和模板标签。其中，[`video-player`](https://miniapp.xiaohongshu.com/doc/DC818836) 从基础库 `3.115.3` 开始支持，[`canvas`](https://miniapp.xiaohongshu.com/doc/DC045922) 从 `3.116.2` 开始支持。[`xhs.createReservation`](https://miniapp.xiaohongshu.com/doc/DC706465) 要求 `3.117.0`，[直播预约、跳转和回放](https://miniapp.xiaohongshu.com/doc/DC975743)要求 `3.120.0`。

实例方法按调用位置报告。目标为 `3.125.4` 时，文件管理器的 [readFileSync](https://miniapp.xiaohongshu.com/doc/DC966714) 已受支持，请求任务的 [onChunkReceived](https://miniapp.xiaohongshu.com/doc/DC473265) 要求 `3.133.0`。该要求只适用于实例方法。扫描器识别链式调用、实例和方法的多层局部别名，以及使用静态属性名的对象解构和解构重命名。对于局部对象和数组字面量，扫描器逐层解析嵌套解构。属性缺失或值为 `undefined` 时，使用该层的默认值。扫描器跳过重新赋值的变量、动态属性名以及受展开语法影响而无法确定来源的值。

方法本身设置备用函数时，扫描器将调用标记为已有保护条件。设置 `ignoreGuarded: true` 可跳过该调用。仅为外层实例设置默认值时，扫描器仍会检查方法版本。

```js
xhs.getFileSystemManager().readFileSync(path)
const task = xhs.request({ url, enableChunked: true })
const network = { task }
const {
  task: { onChunkReceived: listen = fallback },
} = network
listen(handleChunk)
```

扫描器可跨本地 JavaScript 文件追踪实例和提取的方法，支持默认导入、具名导入、命名空间导入、显式转导出、`export *`、`export * as api`，以及 CommonJS 的 `require()`、`module.exports` 和 `exports.name`。显式导出优先。`export *` 不转发默认导出。多条路径指向同一具名导出时只追踪一次，来源冲突或循环中找不到定义时跳过。

动态导入支持 `await` 和 `.then()` 链式调用。路径可使用字符串、无插值的模板字符串或指向这些值且未被重新赋值的局部变量。扫描器会追踪保存导入 Promise 的局部变量，跳过运行时才能确定的路径和被重新赋值的绑定。

普通函数调用和 Promise 成功回调可以复用同一个局部函数或导入的函数。扫描器按位置匹配实参和形参，支持解构和参数默认值。所有已知输入都指向同一实例和方法时，扫描器在函数体内的调用位置报告一次。遇到来源冲突、未知 Promise 或因展开语法而无法确定参数位置的情况时，扫描器跳过对应参数的来源推断。

扫描器按每次调用的实参追踪返回值，支持箭头函数的表达式、三元表达式、提前返回、`if`/`else`，以及直接返回或继续执行下一分支的 `switch`。所有正常返回的路径都必须指向同一实例和方法。抛出异常的路径不提供返回值。遇到空 `return`、缺少返回值或来源冲突时，扫描器停止追踪。

下例中，扫描器在 `page.js` 第一处 `abort` 调用位置报告 `xhs.request().abort` 的版本要求。第二次调用 `select` 时传入的是其他对象。

```js
// select.js
export function select(label, { task }) {
  return task
}
```

```js
// page.js
import { select } from './select'

select('upload', { task: xhs.request({ url }) }).abort()
select('local', { task: other }).abort()
```

扫描器通过 `await` 和 `.then()` 追踪异步函数的返回值、函数返回的 Promise 和全局 `Promise.resolve()`。对容器执行 `await` 时，容器属性中的 Promise 仍需单独解包。

扫描器按输入顺序追踪 `Promise.all()` 和 `Promise.allSettled()` 的静态下标和数组解构，支持从其他文件导入的数组。输入中存在确定被拒绝的 Promise 时，`Promise.all()` 不会进入成功分支。`Promise.allSettled()` 的每个位置独立追踪，只有 `value` 字段提供成功结果。扫描器会跳过动态下标和长度未知的展开元素之后的位置。

```js
// tasks.js
export const inputs = [Promise.resolve(xhs.request({ url }))]
```

```js
// page.js
import { inputs } from './tasks'

Promise.all(inputs).then(([task]) => task.abort())
Promise.allSettled(inputs).then(([{ value: task }]) => task?.abort())
```

扫描器合并 `try` 和 `catch` 中的正常返回值。`finally` 中的 `return` 或 `throw` 会覆盖当前路径此前的结果。直接执行 `await Promise.reject()` 会进入最近的 `catch`，直接返回被拒绝的 Promise 则由调用方处理拒绝。

`.catch(recover)` 和 `.then(select, recover)` 中的恢复回调可以返回新值。所有可能的成功结果都指向同一实例和方法时，扫描器会继续追踪。重新抛出异常或返回被拒绝的 Promise 不会增加成功结果。来源有歧义时，扫描器会跳过诊断，也不会从异常参数推断实例。`.finally()` 正常结束时保留原结果，抛出异常或返回被拒绝的 Promise 时会使链式调用进入拒绝状态。

扫描器识别构建工具生成的 `(0, helpers.use)(task)` 调用。对于 `a ?? b`、`a || b` 和 `a && b`，两个操作数均可追踪到同一来源时才报告实例方法。

下例中，`selectTask` 的两条返回路径都指向同一请求任务。扫描器分别追踪两条 Promise 链的输入，在 `handlers.js` 中的 `task.abort()` 处报告一次。

```js
// handlers.js
export async function selectTask({ network }) {
  const task = network.tasks[0]
  if (network.ready) return task
  return Promise.resolve(task)
}

export function stop(task) {
  task.abort()
}
```

```js
// page.js
import { selectTask, stop } from './handlers'

import('./api').then(selectTask).then(stop)
import('./network').then(selectTask).then(stop)
```

例如，以下调用在 `page.js` 的 `listen` 处报告 `xhs.request().onChunkReceived` 的版本要求。

```js
// network.js
export const network = { tasks: [xhs.request({ url, enableChunked: true })] }
```

```js
// api.js
export * from './network'
```

```js
// page.js
const { network } = await import('./api')

const {
  tasks: [{ onChunkReceived: listen }],
} = network
listen(handleChunk)
```

更新脚本读取指定的 API、组件和模板文档，包括 [post-note-button](https://miniapp.xiaohongshu.com/doc/DC743133)、[group-chat-card](https://miniapp.xiaohongshu.com/doc/DC532545) 和 [template](https://miniapp.xiaohongshu.com/doc/DC803600)。检查范围仅涵盖基础库版本，开发者工具版本、客户端版本和编译架构需单独核对。

维护者可对照[基础库更新日志](https://miniapp.xiaohongshu.com/doc/DC600298)复核 `scripts/xhs.ts` 中的 `releases`，并将新增的详情页加入 `articles`。在仓库根目录运行 `pnpm run update:xhs`，核对 `packages-platforms/xhs/src/data/xhs.json` 的差异，再运行 `pnpm run test packages-platforms/xhs`。如果缺失版本或版本冲突，脚本保留原表并报告错误。
