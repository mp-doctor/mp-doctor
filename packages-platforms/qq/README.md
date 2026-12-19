# @mp-doctor/platform-qq

English | [简体中文](./README.zh-CN.md)

QQ Mini Program adapter for MP Doctor. The main package includes this adapter. Select it with `mp-doctor --platform mp-qq --qq 1.14.0`.

To use the adapter with the standalone engine, install both packages.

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

The recommended preset checks duplicate pages, `tabBar.list` destinations and icons, static routes in `qq` calls and native QML navigators, and local component declarations.

The offline table includes [`qq.getPerformance()`](https://q.qq.com/wiki/develop/miniprogram/API/basic/performance.html). Set `qqBaseLibrary` to the oldest version your project supports to compare it with the required `1.48.0`.

See [QQ Mini Programs](https://mp-doctor.ntnyq.dev/platforms/qq) for file types, package boundaries and offline compatibility data.
