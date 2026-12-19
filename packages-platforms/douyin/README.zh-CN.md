# @mp-doctor/platform-douyin

[English](./README.md) | 简体中文

MP Doctor 抖音小程序适配器。主包已内置该适配器，运行 `mp-doctor --platform mp-toutiao --douyin 2.30.0` 即可使用。

直接调用分析引擎时，安装以下两个包。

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

默认预设检查重复页面、`tabBar.list` 中的页面和图标、`tt` 调用与 TTML 内置 `navigator` 的静态跳转，以及本地组件声明。

文件类型、分包引用限制和离线兼容性数据详见[抖音小程序](https://mp-doctor.ntnyq.dev/zh/platforms/douyin)。

扫描器检查相机和视频实例方法，以及内置 `camera`、`video` 和 `scroll-view` 的部分属性与事件。例如，`bindrefresherrefresh` 和 `catch:refresherrefresh` 使用同一最低版本。
