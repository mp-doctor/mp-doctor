# @mp-doctor/unplugin

English | [简体中文](./README.zh-CN.md)

Bundler integrations for MP Doctor.

```sh
pnpm add -D @mp-doctor/unplugin
```

Set `development` and `production` to override scan settings by mode. Enable `quietRebuilds` to skip identical consecutive console reports. Use `onScan({ report, stats, comparison })` to inspect each scan and changes since the previous build.

When both scans enable `reportOptions.includeFileSizes`, `fileSizeChanges` lists file size changes. When both reports include npm totals, `dependencySizeChanges` lists dependency size changes. Each list is ordered by descending absolute byte difference.

With Bun 1.2.22 or later, set `outdir` in `Bun.build`. The plugin scans that directory only after a successful build writes files to disk.

```ts
import MpDoctor from '@mp-doctor/unplugin/bun'

await Bun.build({
  entrypoints: ['./src/app.ts'],
  outdir: './dist',
  plugins: [MpDoctor({ reports: ['json'] })],
})
```

[Documentation](https://mp-doctor.ntnyq.dev/)
