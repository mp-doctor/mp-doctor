<div align="center">

<img src="./docs/public/logo.svg" width="96" height="96" alt="MP Doctor" />

# MP Doctor

[mp-doctor.ntnyq.dev](https://mp-doctor.ntnyq.dev/)

English | [简体中文](./README.zh-CN.md)

[![CI](https://github.com/mp-doctor/mp-doctor/actions/workflows/ci.yml/badge.svg)](https://github.com/mp-doctor/mp-doctor/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/mp-doctor.svg)](https://www.npmjs.com/package/mp-doctor)

</div>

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

The HTML report ranks npm dependencies by size and shows diagnostic counts by severity. Select a package name to filter findings. With `--include-references` or `reportOptions.includeReferences: true`, select a generated path in the largest files or diagnostics to trace incoming references offline.

The HTML treemap scales each rectangle by bytes. Choose a package to see its file types. Add `--include-file-sizes` to explore directories and files, including small and empty files in the dropdown. Add `--include-references` to view incoming and outgoing links in the dependency graph. Select a file to follow its links.

With `--include-references`, the package graph shows directed reference counts, distinct target files and bytes. Filter main package sources by entry and npm name. Shared files count once per selection.

Target compatibility counts findings with a support result for each environment. A finding can contribute to several targets. Rule distribution groups the saved findings by platform, rule and severity. Select a compatibility count or rule name to filter diagnostics alongside search, severity and dependency filters. CSV exports the matching rows.

Enable `mp/unused-asset`, `mp/circular-dependency` and `mp/duplicate-dependency` to find potentially unused media, dependency cycles and repeated npm packages across build packages. WeChat projects can also enable `wechat/unused-component` to check component declarations.

The `size` preset uses `mp/multiple-dependency-versions` to compare emitted npm manifests and `mp/duplicate-script` to find identical nonempty scripts. Enable `mp/unused-page` and `mp/unused-style` to check unreachable pages and potentially unused style classes.

Use `batch` to save reports by platform and `why` to trace static references. Keep JSON reports from two builds of the same platform to compare risks and package sizes.

```sh
pnpm exec mp-doctor doctor dist/build/mp-weixin
pnpm exec mp-doctor graph dist/build/mp-weixin > graph.dot
pnpm exec mp-doctor platforms
pnpm exec mp-doctor explain mp/large-script
pnpm exec mp-doctor size dist/build/mp-weixin --json --include-file-sizes --include-references
pnpm exec mp-doctor batch mp-weixin mp-toutiao mp-alipay mp-qq mp-baidu mp-xhs -r json --include-references
pnpm exec mp-doctor why common/vendor.js --from reports/mp-doctor/mp-weixin/report.json
pnpm exec mp-doctor compare previous.json reports/mp-doctor/mp-weixin/report.json

pnpm exec mp-doctor compare previous.json current.json --max-new-errors 0 --max-total-growth 5% --markdown
pnpm exec mp-doctor trend previous.json current.json latest.json --html > trend.html
```

The [CI guide](https://mp-doctor.ntnyq.dev/guide/baseline) includes a reusable GitHub Actions workflow and a GitLab CI example. Use `--max-file-growth`, `--max-dependency-growth` and `--max-subpackage-growth` with a default or an exact `name=limit` override. File limits require `--include-file-sizes` on both scans.

The CLI, Node.js API and plugins for Vite, Rollup, Rolldown, Webpack, Rspack, esbuild and Bun share the same engine.

Select `production`, `size` or `legacy` in `extends` for release, size or compatibility checks. The [bundler plugin](https://mp-doctor.ntnyq.dev/guide/unplugin) exposes scan statistics and changes since the last build through `onScan`.

[Guide](https://mp-doctor.ntnyq.dev/guide/getting-started) · [Rules](https://mp-doctor.ntnyq.dev/rules/) · [Rule SDK](https://mp-doctor.ntnyq.dev/developer/create-rule)

## Development

```sh
pnpm install --frozen-lockfile
pnpm run build
pnpm run typecheck
pnpm run typecheck:dist
pnpm run test
pnpm run bench
pnpm docs:dev
```

The workspace groups public packages by responsibility.

- `packages/` contains the public entry point, CLI, reporter and bundler plugins.
- `packages-engine/` contains the analysis core, types, rule SDK, rules and presets.
- `packages-platforms/` contains the adapters and the built-in registry. For example, `wechat/` publishes as `@mp-doctor/platform-wechat` and `registry/` as `@mp-doctor/platforms`.

Platform adapters share internal code in `packages-platforms/_shared/`. Tests import project fixtures from `#testing` in `internal/testing.ts`.

Run `pnpm --filter "./playground/*" run check` to scan the examples.

`pnpm run build` embeds Chrome and iOS Safari support data for built-in rules in `@mp-doctor/core`. Rebuild after changing an MDN path or updating `@mdn/browser-compat-data`. Watch builds and rules that reference other MDN paths load the full dataset on demand.

The rules build embeds the minimum Chrome and iOS versions and entry points for tracked core-js modules. Rebuild after updating `core-js-compat` or changing the module list in `packages-engine/rules/src/javascript/polyfills.ts`. Numeric targets use the embedded data. Watch builds use the installed resolver.

Run `pnpm run bench` to benchmark `analyze()` on 80 generated pages (482 files). It measures the recommended and performance presets and individual script, style and template rules. Each case checks file and finding counts before timing. Sample generation, package builds and report output are excluded. Compare the same row's mean latency in milliseconds and relative margin of error (`rme`) on the same machine and Node.js version.

The package benchmark generates 20 subpackages, 1,000 pages and 4,004 files with file sizes and references enabled. It times full scans, unchanged rebuilds and single-script edits after checking incremental results against a full scan. Run it separately with `pnpm run bench packages/mp-doctor/tests/packages.bench.ts`.

Run `pnpm run bench packages-engine/core/tests/large-scan.bench.ts` for 500, 2,000, 10,000 and 30,000 artifacts in separate Node.js processes. Each fixture includes 20 subpackages, a shared script and 4 KiB of embedded source per page map. The worker checks each incremental result against a full scan for the same inputs. It records a cold incremental scan, three unchanged builds, one page edit, one shared script edit and a target change.

Each sample includes scan time, cache hit rate, miss counts, phase timings and post-GC RSS and heap usage. The report phase measures JSON serialization. Peak RSS includes verification. The separate `stagesMs` pass measures individual operations, including graph indexing and cycle detection. Compare runs on the same machine and use the median for unchanged builds.

First-scan benchmarks cover large JavaScript bundles with and without shadowed names, 500 pages with identical or distinct scripts, and 650 pages that reference modules scanned later. The 650-page cases cover identical dependencies, distinct dependencies and distinct dependencies that each trigger an additional finding at the end or beginning of the file. Each case reports median scan time and median peak resident set size (RSS) across three fresh Node.js processes. Timing starts after imports. Peak RSS includes the entire worker process. All cases use the recommended preset with an empty build cache.

[MIT](./LICENSE) © [ntnyq](https://github.com/ntnyq)
