# @mp-doctor/platform-baidu

[English](./README.md) | 简体中文

MP Doctor 百度智能小程序适配器。主包已内置该适配器，运行 `mp-doctor --platform mp-baidu --baidu 3.60.2` 即可使用。

直接调用分析引擎时，安装以下两个包。

```sh
pnpm add -D @mp-doctor/core @mp-doctor/platform-baidu
```

```ts
import { analyze } from '@mp-doctor/core'
import { baidu } from '@mp-doctor/platform-baidu'

const report = analyze(baidu, {
  targets: { baiduBaseLibrary: '3.60.2' },
  rules: { 'baidu/package-size': ['error', { maxBytes: 2097152 }] },
})
```

默认预设检查重复页面、`tabBar.list` 中的页面和图标、`swan` 调用与 SWAN 内置 `navigator` 的静态跳转，以及本地组件声明。

离线版本表收录了 [`swan.getPerformance()`](https://smartprogram.baidu.com/docs/develop/api/performance/swan-getPerformance/) 等方法。将 `baiduBaseLibrary` 设为项目支持的最低基础库版本，扫描器会将其与该方法要求的 `3.850.1` 比较。

文件类型、分包引用限制和离线兼容性数据详见[百度智能小程序](https://mp-doctor.ntnyq.dev/zh/platforms/baidu)。
