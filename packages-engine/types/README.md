# @mp-doctor/types

English | [简体中文](./README.zh-CN.md)

Public types for MP Doctor reports, rules and platform adapters.

```sh
pnpm add -D @mp-doctor/types
```

Use `CustomRuleContext` for text rules and `PluginRuleContext` for plugins. The legacy `RuleContext` in this package refers to text rules. Prefer `ReportFormat`, `AnalyzerFactory`, `MatchEmitter` and `DependencyHandler` over their respective aliases `Reporter`, `SharedAnalyzer`, `Emit` and `Link`.

`SizeAnalysis` describes raw package sizes, budgets and duplicate assets. `Reference` represents one static occurrence and `ReferenceGraph` indexes occurrences by source and target.

The report groups installations by npm name in `sizeAnalysis.dependencies`, sorted by descending bytes. Each `DependencySize` records the package `name`, file count `files`, total `bytes` and byte counts `byPackage`. The empty key identifies the main package.

Use `BatchReport` for ordered platform reports, `ReportComparison` for risk and size changes, and `ReferenceChainResult` for incoming paths and traversal limits.

Use `MpDoctorPluginOptions` for bundler profiles and `BuildScanResult` for the callback report, `ScanStats` and optional `ReportComparison`.

[Public entries and type migration](https://mp-doctor.ntnyq.dev/api/migration)

`BuildMetadata` labels scans. `ReportTrend` groups ordered builds, risk transitions and growth runs.

[Documentation](https://mp-doctor.ntnyq.dev/)
