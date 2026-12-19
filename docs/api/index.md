# Node.js API

[Public entries and type migration](./migration) · [Reading saved reports](../guide/reports#schema)

```ts
import { analyze, run } from 'mp-doctor'

const report = analyze({ outDir: 'build', targets: { ios: '15.0' } })
console.log(report.summary, report.packages)
run({ outDir: 'build', reports: ['json'] })
```

`analyze(options)` returns a synchronous report. It writes a baseline only when requested. `run(options, print?)` also emits the selected reports. Pass a callback as the second argument to capture terminal output.

`report.packages['']` is the main package size in bytes. `findings` includes supported features. Check `failed` for the result against your threshold.

`defineConfig(options)` returns your options unchanged and provides TypeScript completion. Import `MpDoctorOptions`, `Finding` and `Report` as types from `mp-doctor`.

`resolveConfig(options)` returns the selected `adapter`, merged `config`, available `rules` and `presets` without reading artifacts. Register [additional adapters](../developer/platform) with `platforms` and select one with `platform`. The report includes the resolved `platform` and `targets`.

`resolveConfig` returns a `ResolvedConfig`. Its `config` field is a `ConfigSnapshot` with absolute paths, resolved targets and expanded rule settings. The snapshot has an empty `extends` array to avoid reapplying presets. Keep the original `platforms`, `plugins` and `customRules` registrations when reusing it. Scanning validates paths on disk.

Use `ReportFormat` for a report format name. For `customRules[].check`, use `CustomRuleContext`. The original `RuleContext` from `mp-doctor` still describes this callback. The SDK’s `RuleContext` describes `PluginRuleContext` for `create`.

```ts
import { analyze, resolveConfig } from 'mp-doctor'
import type { MpDoctorOptions } from 'mp-doctor'

function scan(options: MpDoctorOptions) {
  const { config } = resolveConfig(options)
  return analyze({ ...options, ...config })
}
```

`resolveConfig().ruleMetadata` maps full IDs to the same data used by the CLI's `rules` command and the rule reference. Use `rules` for executable definitions and `config.rules` for effective severities and options.

```ts
import { resolveConfig } from 'mp-doctor'

const { ruleMetadata } = resolveConfig()
const rule = ruleMetadata['wechat/package-size']
console.log(rule?.defaultOptions, rule?.example)
```

## File sizes and cross-package references

Set `reportOptions.includeFileSizes: true` to list each selected path, package, kind and byte count in scan order in `sizeAnalysis.fileSizes`. With `reportOptions.includeReferences`, `sizeAnalysis.mainPackageSources` lists entry paths and npm names for reachable main files, and `sizeAnalysis.packageReferences` groups links by source and target package.

Main entries include the app, custom tab bar and main pages. Each file appears once with all its `entries`. Navigation does not load a page into the referring entry. Cross-package counts require both endpoints to be selected and skip page and route declarations in `app.json`. Each ordered pair counts occurrences, distinct target files and their combined bytes. The empty string denotes the main package.

## File dependency graph

```ts
import { analyze, createReferenceGraph, findReferenceChains } from 'mp-doctor'

const report = analyze({
  outDir: 'build',
  reportOptions: { includeReferences: true, includeFileSizes: true },
})
const graph = createReferenceGraph(report.references ?? [])
console.log(graph.outgoing.get('app.js'))
console.log(graph.incoming.get('images/logo.png'))
console.log(findReferenceChains(graph, 'images/logo.png', { limit: 10 }))
```

The scanner collects references on request or when a rule subscribes to `references(graph)`. Only an explicit export adds `references` to the report. Each occurrence records the build-relative paths `from` and `to`. The `kind` distinguishes imports, require calls, components, templates, styles, assets and routes. The zero-based `offset` counts UTF-16 code units after removing a leading BOM.

All built-in adapters resolve references from selected files, including references to excluded targets. Dynamic paths, external URLs and missing targets are skipped. Incremental scans restore cached edges and resolve them again when candidate paths change.

`findReferenceChains(graph, file, options?)` returns `{ file, chains, truncated }`. Each path contains `references` in source-to-target order and a `reason` of `root`, `cycle` or `depth`. The result sets `truncated` when a limit prevents further traversal. Configure `limit` (default 50 paths) and `maxDepth` (default 100 edges per path).

## Compare reports

```ts
import { analyze, compareReports } from 'mp-doctor'

const reportOptions = { includeFileSizes: true }
const previous = analyze({ outDir: 'build/old', reportOptions })
const current = analyze({ outDir: 'build/new', reportOptions })
const diff = compareReports(previous, current)
console.log(diff.added.length, diff.totalBytes.delta)
console.log(diff.fileSizeChanges, diff.dependencySizeChanges)
```

When both scans enable `reportOptions.includeFileSizes`, `fileSizeChanges` lists file size changes. When both reports include npm totals, `dependencySizeChanges` lists dependency size changes. Each list is ordered by descending absolute byte difference.

`compareReports` accepts two reports from the same platform and returns a `ReportComparison`. See [Report comparison](../guide/reports#report-comparison).

## Batch scans

```ts
import { runBatch } from 'mp-doctor'

const batch = runBatch([
  {
    platform: 'mp-weixin',
    targets: { wechatBaseLibrary: '2.30.0' },
    reports: ['json'],
  },
  {
    platform: 'mp-alipay',
    targets: { alipayBaseLibrary: '2.7.0' },
    reports: ['json'],
  },
])
console.log(
  batch.failed,
  batch.reports.map(report => report.summary),
)
```

`analyzeBatch(scans)` and `runBatch(scans, print?)` return complete reports in input order and set `failed` if any platform reaches its own threshold. Provide at least one independent `MpDoctorOptions` entry and use each platform ID once. Both functions apply baseline updates in sequence. Only `runBatch` emits reports. File reports default to `reports/mp-doctor/{platform}`. Use distinct custom output directories and keep reports and baselines outside every build directory.

## Historical reports

`analyzeTrend(reports, by?)` accepts saved snapshots or in-memory reports. Supply `build` metadata on each report for `commit`, `time` or `version`. `ReportTrend.growth` uses one-based positions in the ordered `builds` array.

```ts
import { readFileSync } from 'node:fs'
import { formatTrend } from '@mp-doctor/reporter'
import { analyzeTrend, parseReportSnapshot } from 'mp-doctor'

const reports = ['a.json', 'b.json', 'c.json'].map(path =>
  parseReportSnapshot(JSON.parse(readFileSync(path, 'utf8'))),
)
const html = formatTrend(analyzeTrend(reports), 'html')
```
