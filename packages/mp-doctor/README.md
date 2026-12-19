# MP Doctor

English | [简体中文](./README.zh-CN.md)

[![CI](https://github.com/mp-doctor/mp-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/mp-doctor/mp-doctor/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/mp-doctor.svg)](https://www.npmjs.com/package/mp-doctor)

MP Doctor scans compiled mini program files for unsupported JavaScript, regular expressions, styles and host APIs. All built-in adapters check page registration, navigation, local components, file references, package boundaries and bundle size. WeChat checks also cover deprecated APIs, WXS syntax and Skyline styles.

Keep all MP Doctor packages on the same version. See the [compatibility policy, migration guide and FAQ](https://mp-doctor.ntnyq.dev/api/migration) before upgrading.

## Quick start

Requires Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`. Build your mini program first, then run the scanner.

```sh
pnpm add -D mp-doctor
pnpm exec mp-doctor dist/build/mp-weixin
```

WeChat is the default. For [Douyin](https://mp-doctor.ntnyq.dev/platforms/douyin), [Alipay](https://mp-doctor.ntnyq.dev/platforms/alipay), [QQ](https://mp-doctor.ntnyq.dev/platforms/qq), [Baidu](https://mp-doctor.ntnyq.dev/platforms/baidu) and [Xiaohongshu](https://mp-doctor.ntnyq.dev/platforms/xhs), select the platform and its minimum base library version together.

```sh
pnpm exec mp-doctor --platform mp-toutiao --douyin 2.30.0
pnpm exec mp-doctor --platform mp-alipay --alipay 2.7.0
pnpm exec mp-doctor --platform mp-qq --qq 1.14.0
pnpm exec mp-doctor --platform mp-baidu --baidu 3.60.2
pnpm exec mp-doctor --platform mp-xhs --xhs 3.148.0
```

Create `mp-doctor.config.ts` at the project root. Replace the example targets with the minimum versions you support.

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  extends: ['recommended'],
  targets: { ios: '15.0', chrome: '80', wechatBaseLibrary: '2.30.0' },
  rules: { 'js/no-intl': 'error' },
  reports: ['console', 'html'],
  failOn: 'error',
})
```

The HTML report shows main package, subpackage and combined sizes. Enable the `performance` preset to find duplicate assets. Set `maxBytes` on `wechat/main-package-size` and `wechat/total-package-size` for separate budgets. Use `reportOptions.includeReferences: true` to export static file references in JSON.

Set `reportOptions.includeFileSizes: true` to list each selected path, package, kind and byte count in scan order in `sizeAnalysis.fileSizes`. With `reportOptions.includeReferences`, `sizeAnalysis.mainPackageSources` lists entry paths and npm names for reachable main files, and `sizeAnalysis.packageReferences` groups links by source and target package.

The HTML treemap scales each rectangle by bytes. Choose a package to see its file types. Add `--include-file-sizes` to explore directories and files, including small and empty files in the dropdown. Add `--include-references` to view incoming and outgoing links in the dependency graph. Select a file to follow its links.

With `--include-references`, the package graph shows directed reference counts, distinct target files and bytes. Filter main package sources by entry and npm name. Shared files count once per selection.

Target compatibility counts findings with a support result for each environment. A finding can contribute to several targets. Rule distribution groups the saved findings by platform, rule and severity. Select a compatibility count or rule name to filter diagnostics alongside search, severity and dependency filters. CSV exports the matching rows.

Use `batch` to save reports by platform and `why` to trace static references. Keep JSON reports from two builds of the same platform to compare risks and package sizes.

```sh
pnpm exec mp-doctor batch mp-weixin mp-toutiao mp-alipay mp-qq mp-baidu mp-xhs -r json --include-references
pnpm exec mp-doctor why common/vendor.js --from reports/mp-doctor/mp-weixin/report.json
pnpm exec mp-doctor compare previous.json reports/mp-doctor/mp-weixin/report.json

pnpm exec mp-doctor compare previous.json current.json --max-new-errors 0 --max-total-growth 5% --markdown
pnpm exec mp-doctor trend previous.json current.json latest.json --html > trend.html
```

The CLI, Node.js API and plugins for Vite, Rollup, Rolldown, Webpack, Rspack, esbuild and Bun share the same engine.

Select `production`, `size` or `legacy` in `extends` for release, size or compatibility checks. The [bundler plugin](https://mp-doctor.ntnyq.dev/guide/unplugin) exposes scan statistics and changes since the last build through `onScan`.

Scan JSON uses `schemaVersion: 1`. Unversioned reports remain readable. See [report compatibility](https://mp-doctor.ntnyq.dev/guide/reports#schema). Use `parseReportSnapshot` for comparison fields and `parseReportReferences` for graph edges.

[Guide](https://mp-doctor.ntnyq.dev/guide/getting-started) · [Rules](https://mp-doctor.ntnyq.dev/rules/) · [Rule SDK](https://mp-doctor.ntnyq.dev/developer/create-rule)
