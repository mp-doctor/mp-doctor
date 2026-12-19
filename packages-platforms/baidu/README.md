# @mp-doctor/platform-baidu

English | [简体中文](./README.zh-CN.md)

Baidu Smart Program adapter for MP Doctor. The main package includes this adapter. Select it with `mp-doctor --platform mp-baidu --baidu 3.60.2`.

To use the adapter with the standalone engine, install both packages.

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

The recommended preset checks duplicate pages, `tabBar.list` destinations and icons, static routes in `swan` calls and native SWAN navigators, and local component declarations.

The offline table includes [`swan.getPerformance()`](https://smartprogram.baidu.com/docs/develop/api/performance/swan-getPerformance/). Set `baiduBaseLibrary` to the oldest version your project supports to compare it with the required `3.850.1`.

See [Baidu Smart Programs](https://mp-doctor.ntnyq.dev/platforms/baidu) for file types, package boundaries and offline compatibility data.
