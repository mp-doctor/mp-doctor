# @mp-doctor/platform-qq

[English](./README.md) | 简体中文

MP Doctor QQ 小程序适配器。主包已内置该适配器，运行 `mp-doctor --platform mp-qq --qq 1.14.0` 即可使用。

直接调用分析引擎时，安装以下两个包。

```sh
pnpm add -D @mp-doctor/core @mp-doctor/platform-qq
```

```ts
import { analyze } from '@mp-doctor/core'
import { qq } from '@mp-doctor/platform-qq'

const report = analyze(qq, {
  targets: { qqBaseLibrary: '1.14.0' },
  rules: { 'qq/package-size': ['error', { maxBytes: 2097152 }] },
})
```

默认预设检查重复页面、`tabBar.list` 中的页面和图标、`qq` 调用与 QML 内置 `navigator` 的静态跳转，以及本地组件声明。

离线版本表收录了 [`qq.getPerformance()`](https://q.qq.com/wiki/develop/miniprogram/API/basic/performance.html) 等方法。将 `qqBaseLibrary` 设为项目支持的最低基础库版本，扫描器会将其与该方法要求的 `1.48.0` 比较。

文件类型、分包引用限制和离线兼容性数据详见[QQ 小程序](https://mp-doctor.ntnyq.dev/zh/platforms/qq)。
