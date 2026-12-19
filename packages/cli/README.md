# @mp-doctor/cli

English | [简体中文](./README.zh-CN.md)

Command-line interface for MP Doctor.

```sh
pnpm add -D @mp-doctor/cli
```

Use `batch` to save reports by platform and `why` to trace static references. Keep JSON reports from two builds of the same platform to compare risks and package sizes.

Compare saved reports with `--max-new-errors`, `--max-new-warnings`, `--max-main-growth`, `--max-subpackage-growth` or `--max-total-growth`. Growth accepts bytes, binary units or percentages. Exceeding a limit returns 1. Invalid inputs return 2 and scan exceptions return 3.

Run `size` to rank npm dependencies by size. Use `size --json` for byte counts per package in `sizeAnalysis.dependencies`.

Run `init --json --platform mp-qq` to generate `mp-doctor.config.json` and a local `mp-doctor.schema.json`. Editors suggest target keys, presets, rules and options for that platform. After upgrading or changing platforms, refresh the schema with `mp-doctor schema --platform mp-qq > mp-doctor.schema.json` and match the config’s `platform`. Use TypeScript for plugins, functions and additional adapters.

By default `init` creates a TypeScript config. It accepts `--platform` and `--out-dir` and stops if a config already exists.

`doctor [outDir]` checks configuration, the build directory, `app.json`, the host rule and the API version table. Exit codes are 0 for success, 1 for a build or platform data problem and 2 for invalid configuration. Use `--json` for individual check results.

`graph [outDir]` writes Graphviz DOT to stdout, preserving repeated references, kinds and offsets. Use `--json` for a JSON object with `references`. Reading a saved graph with `--from` skips the project config and build directory.

```sh
pnpm exec mp-doctor doctor dist/build/mp-weixin
pnpm exec mp-doctor graph dist/build/mp-weixin > graph.dot
pnpm exec mp-doctor platforms
pnpm exec mp-doctor explain mp/large-script
pnpm exec mp-doctor size dist/build/mp-weixin --json --include-file-sizes --include-references
pnpm exec mp-doctor dist/build/mp-weixin -r html --include-file-sizes --include-references
pnpm exec mp-doctor batch mp-weixin mp-toutiao mp-alipay mp-qq mp-baidu mp-xhs -r json --include-references
pnpm exec mp-doctor why common/vendor.js --from reports/mp-doctor/mp-weixin/report.json
pnpm exec mp-doctor compare previous.json reports/mp-doctor/mp-weixin/report.json

pnpm exec mp-doctor compare previous.json current.json --max-new-errors 0 --max-total-growth 5% --markdown
pnpm exec mp-doctor trend previous.json current.json latest.json --html > trend.html
```

The [CI guide](https://mp-doctor.ntnyq.dev/guide/baseline) includes a reusable GitHub Actions workflow and a GitLab CI example. Use `--max-file-growth`, `--max-dependency-growth` and `--max-subpackage-growth` with a default or an exact `name=limit` override. File limits require `--include-file-sizes` on both scans.

Scan JSON uses `schemaVersion: 1`. Unversioned reports remain readable. See [report compatibility](https://mp-doctor.ntnyq.dev/guide/reports#schema).

[Documentation](https://mp-doctor.ntnyq.dev/)
