# @mp-doctor/platforms

English | [简体中文](./README.zh-CN.md)

The main package, CLI and bundler plugins share this ordered registry. The first adapter, WeChat, is the default. The main package also exports `platforms`.

```sh
pnpm add -D @mp-doctor/core @mp-doctor/platforms
```

```ts
import { analyze } from '@mp-doctor/core'
import { platforms } from '@mp-doctor/platforms'

const report = analyze(platforms, { platform: 'mp-qq' })
```
