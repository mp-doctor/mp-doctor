# 构建插件

在项目根目录添加 `mp-doctor.config.ts`。CLI 自动查找该文件，插件使用显式传入的选项。

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-weixin',
  targets: {
    ios: '15.0',
    chrome: '80',
    wechatBaseLibrary: '2.30.0',
  },
  rules: {
    'js/no-intl': 'error',
    'js/no-bigint': 'error',
    'regexp/unicode-property-escapes': 'error',
    'wechat/no-local-webp': 'warn',
  },
  reports: ['console', 'json', 'html'],
  reportDir: 'reports/mp-doctor',
  failOn: 'error',
})
```

在 `vite.config.ts` 中将插件放在 uni-app 和重写产物的插件之后。多端项目可用 `UNI_PLATFORM` 限定检查范围。

```ts
import uni from '@dcloudio/vite-plugin-uni'
import MpDoctor from 'mp-doctor/vite'
import { defineConfig } from 'vite'
import options from './mp-doctor.config'

export default defineConfig({
  plugins: [
    uni(),
    process.env.UNI_PLATFORM === 'mp-weixin' && MpDoctor(options),
  ],
})
```

Vite 只在构建时运行检查。插件默认使用构建工具的输出目录，显式设置的 `outDir` 优先。如果还有构建结束后执行的复制脚本，可在脚本完成后运行 CLI。构建插件需要产物实际写入磁盘。

其他适配器的默认导出使用相同的选项。

| 构建工具 | 包入口               |
| -------- | -------------------- |
| Rollup   | `mp-doctor/rollup`   |
| Rolldown | `mp-doctor/rolldown` |
| Webpack  | `mp-doctor/webpack`  |
| Rspack   | `mp-doctor/rspack`   |
| esbuild  | `mp-doctor/esbuild`  |
| Bun      | `mp-doctor/bun`      |

独立包也提供相同的子路径，例如 `@mp-doctor/unplugin/vite`。

## Bun

使用 Bun 1.2.22 或更高版本时，设置 `Bun.build` 的 `outdir`。插件仅在构建成功且产物写入磁盘后扫描该目录。

```ts
import MpDoctor from 'mp-doctor/bun'

await Bun.build({
  entrypoints: ['./src/app.ts'],
  outdir: './dist',
  plugins: [MpDoctor({ reports: ['json'] })],
})
```

## 增量扫描

每个插件实例在内存中保留上一次扫描结果。使用内置适配器时，重复构建会复用未变化的脚本、样式和模板诊断。插件先检查文件元数据，构建工具重写文件后再比较文本摘要。配置清单、Source Map 和引用路径发生变化时，插件会重新检查受影响的文件。

每轮构建都会更新文件列表、分包体积、基线比较结果、报告和失败状态。输出目录、目标版本、排除项或规则配置变更会触发全量扫描。配置 `plugins` 或启用 `customRules` 回调时，每轮重新执行检查。通过文件级覆盖启用的自定义规则也适用。仅注册且未启用的自定义规则允许复用诊断。未变化且长度不超过 512 个 UTF-16 码元的 JSON 文件可以复用文本，每份快照最多保留 1 MiB 文本，平台检查仍会执行。CLI 和独立调用的 `analyze()` 不跨轮次保留缓存。

## 构建模式与扫描回调

在构建插件中设置 `development` 和 `production`，分别覆盖开发与生产构建的扫描选项。插件依次读取显式 `mode`、Vite 或 Webpack/Rspack 的模式、`NODE_ENV`。第一个已设置的值为 `development` 时选择开发配置，其他情况使用生产配置。自定义模式或监听构建可显式指定 `mode`。插件按键合并 `rules` 和 `targets`，其余选项整体替换。使用 `extends` 选择同名的 `production` 预设。

```ts
import MpDoctor from 'mp-doctor/vite'

export default MpDoctor({
  development: { extends: ['recommended'], failOn: 'never' },
  production: { extends: ['production'], failOn: 'error' },
  quietRebuilds: true,
  onScan({ stats, comparison }) {
    console.log(
      stats.durationMs,
      stats.cacheHitRate,
      stats.cacheMisses,
      stats.timings,
    )
    if (comparison) {
      console.log(comparison.added.length, comparison.resolved.length)
    }
  },
})
```

插件写完报告后调用 `onScan`，等待回调完成后再执行失败判定。回调抛出异常或返回拒绝的 Promise 会导致构建失败。`quietRebuilds` 默认关闭。开启后，同一构建连续两次的终端报告完全相同时，只打印第一次。每次扫描仍会更新报告文件、调用回调并检查失败阈值。

回调参数 `BuildScanResult` 包含 `mode`、绝对路径 `outDir`、筛选前的 `report` 及以下数据。

- `stats.durationMs` 从配置解析计时到扫描和基线处理完成，单位为毫秒。报告写入和回调耗时另计。
- `stats.cacheHits` 统计复用诊断的文件，`analyzedFiles` 统计实际执行文件检查的文件，`skippedFiles` 统计仅计入体积的文件。三项之和为 `report.files`。跨文件规则要求重新访问文件时，复用资源摘要仍计入实际检查。
- `stats.cacheHitRate` 为命中数除以命中数与实际检查文件数之和，取值范围为 0 到 1。仅统计体积的文件不参与计算，分母为零时返回 0。
- `stats.cacheMisses` 按每个实际检查文件的首个未命中原因计数。首次扫描为 `cold`，配置变化为 `configuration`，新增文件为 `newFile`，产物变化为 `content`，同名相邻映射文件变化为 `sourceMap`，其余依赖变化为 `dependency`。平台限制、启用扩展、跨文件检查和上轮无法缓存分别记为 `adapter`、`extension`、`projectRule`、`uncacheable`。
- `stats.timings` 以毫秒记录文件遍历 `traversal`、读取 `read`、解析 `parse`、规则执行 `rules`、引用解析与依赖图汇总 `dependencies`、报告生成和写入 `report`。嵌套计时只记入最内层阶段。配置、缓存管理和基线处理等工作计入总耗时。报告输出单独计时。
- `comparison` 使用 `compareReports()` 比较相邻两次扫描的警告和错误，包含新增项 `added`、已解决项 `resolved`、级别变化 `changed`、未变化数量 `unchanged` 和体积差异。首次扫描或切换输出目录、平台、构建模式时省略该字段。达到失败阈值的扫描也参与下一次对比。基线仍决定 `report.summary.new` 和失败判定。

## TypeScript 声明

使用 `mp-doctor/webpack` 等入口时，可以关闭 `skipLibCheck`，无需安装其他构建器。

如果项目直接导入 `webpack@5.114.1` 的类型，TypeScript 7.1 在 `ESNext` 标准库下可能报告 `SerializedMap` 和 `SerializedSet` 的迭代器类型冲突（`TS2430`），详见 [webpack#24246](https://github.com/webpack/webpack/issues/24246)。MP Doctor 在开发时使用 `skipLibCheck: true`，检查发布声明和构建器兼容性时使用独立配置，设置 `skipLibCheck: false` 和 `lib: ["DOM", "ES2023"]`。后者仅限制这次检查可用的标准库类型。
