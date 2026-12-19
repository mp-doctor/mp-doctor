# @mp-doctor/core

English | [简体中文](./README.zh-CN.md)

Platform-independent analysis engine for MP Doctor.

```sh
pnpm add -D @mp-doctor/core
```

In `host.globalVersions`, use a version string for the minimum base library version or `false` for a global unavailable in the logic layer. All six built-in platforms report `window`, `document`, `navigator` and `localStorage` as `unsupported`.

Use `resolveConfig(platforms, options)` before a build to inspect a `ResolvedConfig`. Its `config` field is a `ConfigSnapshot` with absolute paths and expanded presets. Supply the original `platforms`, `plugins` and `customRules` registrations when scanning with that snapshot.

Set `reportOptions.includeReferences` to collect static references. Use `createReferenceGraph(report.references ?? [])` to look up incoming and outgoing edges by build-relative path.

Set `reportOptions.includeFileSizes: true` to list each selected path, package, kind and byte count in scan order in `sizeAnalysis.fileSizes`. With `reportOptions.includeReferences`, `sizeAnalysis.mainPackageSources` lists entry paths and npm names for reachable main files, and `sizeAnalysis.packageReferences` groups links by source and target package.

The report groups installations by npm name in `sizeAnalysis.dependencies`, sorted by descending bytes. Each `DependencySize` records the package `name`, file count `files`, total `bytes` and byte counts `byPackage`. The empty key identifies the main package.

Use `analyzeBatch(platforms, scans, output?)` for independent platform scans. Compare two reports from the same platform with `compareReports(previous, current)` and trace incoming paths with `findReferenceChains(graph, file)`.

Use `isScanError(cause)` to identify exceptions from artifact scanning and baseline processing after configuration and path validation.

When both scans enable `reportOptions.includeFileSizes`, `fileSizeChanges` lists file size changes. When both reports include npm totals, `dependencySizeChanges` lists dependency size changes. Each list is ordered by descending absolute byte difference.

Read `stats` in the output handler of `createIncrementalAnalyzer(platforms, (report, { stats }) => console.log(stats.cacheHitRate, stats.cacheMisses, stats.timings))`. The hit rate excludes size-only files. Each analyzed file contributes one miss reason. Phase timings use milliseconds. Core invokes the handler before output, so `timings.report` is zero here. Bundler plugins measure report output before calling `onScan`.

Scan JSON uses `schemaVersion: 1`. Unversioned reports remain readable. See [report compatibility](https://mp-doctor.ntnyq.dev/guide/reports#schema). Use `parseReportSnapshot` for comparison fields and `parseReportReferences` for graph edges.

Use `analyzeTrend(reports, by?)` to summarize at least two scans of one platform by input order, commit, time or version.

[Documentation](https://mp-doctor.ntnyq.dev/)
