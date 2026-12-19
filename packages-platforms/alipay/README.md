# @mp-doctor/platform-alipay

English | [简体中文](./README.zh-CN.md)

Alipay Mini Program adapter for MP Doctor. The main package includes this adapter. Select it with `mp-doctor --platform mp-alipay --alipay 2.7.0`.

To use the adapter with the standalone engine, install both packages.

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

The recommended preset checks duplicate pages, `tabBar.items` destinations and icons, static routes in `my` calls and native AXML navigators, and local component declarations.

See [Alipay Mini Programs](https://mp-doctor.ntnyq.dev/platforms/alipay) for file types, package boundaries and offline compatibility data.
