# @mp-doctor/unplugin

[English](./README.md) | 简体中文

MP Doctor 构建工具适配器。

```sh
pnpm add -D @mp-doctor/unplugin
```

使用 `development` 和 `production` 分别覆盖开发与生产构建配置。开启 `quietRebuilds` 可跳过连续相同的终端报告。通过 `onScan({ report, stats, comparison })` 获取每次扫描的报告、统计和相邻构建差异。

两次扫描均开启 `reportOptions.includeFileSizes` 时，`fileSizeChanges` 列出文件体积变化。两份报告均含 npm 统计时，`dependencySizeChanges` 列出依赖体积变化。两组结果按字节变化绝对值降序排列。

使用 Bun 1.2.22 或更高版本时，设置 `Bun.build` 的 `outdir`。插件仅在构建成功且产物写入磁盘后扫描该目录。

```ts
import MpDoctor from '@mp-doctor/unplugin/bun'

await Bun.build({
  entrypoints: ['./src/app.ts'],
  outdir: './dist',
  plugins: [MpDoctor({ reports: ['json'] })],
})
```

[使用文档](https://mp-doctor.ntnyq.dev/zh/)
