# @mp-doctor/platform-alipay

[English](./README.md) | 简体中文

MP Doctor 支付宝小程序适配器。主包已内置该适配器，运行 `mp-doctor --platform mp-alipay --alipay 2.7.0` 即可使用。

直接调用分析引擎时，安装以下两个包。

```sh
pnpm add -D @mp-doctor/core @mp-doctor/platform-alipay
```

```ts
import { analyze } from '@mp-doctor/core'
import { alipay } from '@mp-doctor/platform-alipay'

const report = analyze(alipay, {
  targets: { alipayBaseLibrary: '2.7.0' },
  rules: { 'alipay/package-size': ['error', { maxBytes: 2097152 }] },
})
```

默认预设检查重复页面、`tabBar.items` 中的页面和图标、`my` 调用与 AXML 内置 `navigator` 的静态跳转，以及本地组件声明。

文件类型、分包引用限制和离线兼容性数据详见[支付宝小程序](https://mp-doctor.ntnyq.dev/zh/platforms/alipay)。
