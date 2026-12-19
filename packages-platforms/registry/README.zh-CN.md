# @mp-doctor/platforms

[English](./README.md) | 简体中文

主包、CLI 和构建插件共用这份内置平台列表。首项微信小程序是默认平台。主包也导出 `platforms`。

```sh
pnpm add -D @mp-doctor/core @mp-doctor/platforms
```

```ts
import { analyze } from '@mp-doctor/core'
import { platforms } from '@mp-doctor/platforms'

const report = analyze(platforms, { platform: 'mp-qq' })
```
