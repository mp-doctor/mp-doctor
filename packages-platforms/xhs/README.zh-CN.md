# @mp-doctor/platform-xhs

[English](./README.md) | 简体中文

MP Doctor 小红书小程序适配器。主包已内置该适配器，运行 `mp-doctor --platform mp-xhs --xhs 3.148.0` 即可使用。

直接调用分析引擎时，安装以下两个包。

```sh
pnpm add -D @mp-doctor/core @mp-doctor/platform-xhs
```

```ts
import { analyze } from '@mp-doctor/core'
import { xhs } from '@mp-doctor/platform-xhs'

const report = analyze(xhs, {
  targets: { xhsBaseLibrary: '3.148.0' },
  rules: { 'xhs/package-size': ['error', { maxBytes: 2097152 }] },
})
```

默认预设检查重复页面、`tabBar.list` 中的页面和图标、`xhs` 调用与 XHSML 内置 `navigator` 的静态跳转，以及本地组件声明。

设置 `xhsBaseLibrary` 后，扫描器会按离线表检查全局 API、文件管理器和网络请求任务的实例方法，以及 XHSML 内置标签。扫描器识别链式调用、实例和方法的多层局部别名、对象和数组的嵌套解构及解构默认值，跳过重新赋值的变量。对于本地 ES 模块和 CommonJS 模块，扫描器可跨文件追踪导出的实例和方法，并在调用位置报告版本要求。支持 `export *`、`export * as api`，以及路径可静态确定的 `await import()` 和 `import().then()` 链式调用。成功回调支持内联函数、重复使用的局部具名函数和跨文件导入的函数。

扫描器按每次调用的实参追踪返回值，支持按位置传参、解构和参数默认值。异步函数的返回值可通过 `await` 和 `.then()` 追踪。扫描器会合并条件分支、`try/catch/finally` 和 `.catch()`、`.then()` 恢复回调的返回值。所有正常结果都指向同一实例和方法时，扫描器会继续追踪。扫描器支持通过静态下标和解构追踪 `Promise.all()` 的各项结果及 `Promise.allSettled()` 的 `value` 字段。所有已知输入都指向同一实例和方法时，扫描器在函数体内的调用位置报告一次。

扫描器识别 JavaScript、CSS、XHSML 和 SJS。配置示例、兼容性数据与更新方式详见[小红书小程序](https://mp-doctor.ntnyq.dev/zh/platforms/xhs)。
