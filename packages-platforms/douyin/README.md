# @mp-doctor/platform-douyin

English | [简体中文](./README.zh-CN.md)

Douyin Mini Program adapter for MP Doctor. The main package includes this adapter. Select it with `mp-doctor --platform mp-toutiao --douyin 2.30.0`.

To use the adapter with the standalone engine, install both packages.

```sh
pnpm add -D @mp-doctor/core @mp-doctor/platform-douyin
```

```ts
import { analyze } from '@mp-doctor/core'
import { douyin } from '@mp-doctor/platform-douyin'

const report = analyze(douyin, {
  targets: { douyinBaseLibrary: '2.30.0' },
  rules: { 'douyin/package-size': ['error', { maxBytes: 2097152 }] },
})
```

The recommended preset checks duplicate pages, `tabBar.list` destinations and icons, static routes in `tt` calls and native TTML navigators, and local component declarations.

See [Douyin Mini Programs](https://mp-doctor.ntnyq.dev/platforms/douyin) for file types, package boundaries and offline compatibility data.

The scanner checks camera and video context methods, plus selected attributes and events on native `camera`, `video` and `scroll-view` tags. For example, `bindrefresherrefresh` and `catch:refresherrefresh` share the same threshold.
