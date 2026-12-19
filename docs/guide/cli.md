# CLI

The default directory is `dist/build/mp-weixin`. Pass a directory as the first argument to scan another build. Use `-c` or `--config` to load a specific file. Explicit command-line flags override individual config fields.

```sh
pnpm exec mp-doctor --help
pnpm exec mp-doctor --platform mp-weixin --ios 15.0 --chrome 80 --wechat 2.30.0 -r console,json,html
pnpm exec mp-doctor --platform mp-toutiao --douyin 2.30.0 -r json
pnpm exec mp-doctor --platform mp-alipay --alipay 2.7.0 -r json
pnpm exec mp-doctor --platform mp-qq --qq 1.14.0 -r json
pnpm exec mp-doctor --platform mp-baidu --baidu 3.60.2 -r json
pnpm exec mp-doctor --platform mp-xhs --xhs 3.148.0 -r json
pnpm exec mp-doctor platforms
pnpm exec mp-doctor explain mp/large-script
pnpm exec mp-doctor size dist/build/mp-weixin --json --include-file-sizes --include-references
pnpm exec mp-doctor --target wechatBaseLibrary=2.30.0 --baseline mp-doctor.baseline.json --new-only
pnpm exec mp-doctor rules wechat/package-size
pnpm exec mp-doctor presets
pnpm exec mp-doctor print-config
pnpm exec mp-doctor validate
pnpm exec mp-doctor prompt rule --name no-test-domain --description 'Detect staging URLs'
pnpm exec mp-doctor prompt plugin --output prompts/plugin.md
```

`rules` prints JSON keyed by rule ID. With an ID it returns one entry with `meta`, `acceptsOptions`, `optionSchema` and `defaultOptions` when available, an `example` and the `presets` that enable it. For example, the package size rule shows a 2 MiB example and an empty defaults object. Use `print-config` for the project's effective settings.

Use `platforms` to list built-in and configured adapters. An asterisk marks the active platform. Run `explain <ID>` to see the description, default severity, presets, fix and configuration example. Both commands work before the build.

Scans, batch scans and `size` accept `--include-file-sizes` for all file sizes and `--include-references` for main package attribution and cross-package totals.

`size [outDir]` shows package bytes, budgets, npm dependencies by size, the ten largest files and duplicate assets. This read-only query exits with 0 even when a budget is exceeded and skips baseline and report writes. Both `size` and `platforms` support `--json`.

Single and batch scans accept repeated `--target key=version` flags. Use `ios`, `chrome` or an adapter's `target` such as `demoBaseLibrary`. The last value for a key wins, with dedicated flags such as `--ios` taking precedence. Use `--new-only` to hide existing baseline findings while preserving the full summary and failure status.

`init` creates a new configuration. `rules` accepts an optional rule ID. `presets`, `print-config` and `validate` load the configuration without scanning the build. Prompts are generated locally from installed types and versions. Redirect stdout or use `--output` to create a new file.

Use `--report-dir` for file reports. Repeat `-r` or separate formats with commas. Redirected text is plain by default. Use `--color` or `--no-color` to override it. See [baseline and CI](./baseline) for exit codes.

Scanning, `rules`, `presets`, `print-config`, `validate` and `prompt` accept `--platform` and `--config`. The CLI selection overrides `platform` in the configuration. Targets, rules and presets must match the selected platform. See the [registration example](../developer/platform).

## Initialize, check and export

```sh
pnpm exec mp-doctor init --json --platform mp-qq --out-dir dist/build/mp-qq
pnpm exec mp-doctor doctor --json
pnpm exec mp-doctor graph --json > graph.json
pnpm exec mp-doctor graph --from graph.json > graph.dot
```

By default `init` creates a TypeScript config. It accepts `--platform` and `--out-dir` and stops if a config already exists.

`doctor [outDir]` checks configuration, the build directory, `app.json`, the host rule and the API version table. Exit codes are 0 for success, 1 for a build or platform data problem and 2 for invalid configuration. Use `--json` for individual check results.

`graph [outDir]` writes Graphviz DOT to stdout, preserving repeated references, kinds and offsets. Use `--json` for a JSON object with `references`. Reading a saved graph with `--from` skips the project config and build directory.

Run `init --json --platform mp-qq` to generate `mp-doctor.config.json` and a local `mp-doctor.schema.json`. Editors suggest target keys, presets, rules and options for that platform. After upgrading or changing platforms, refresh the schema with `mp-doctor schema --platform mp-qq > mp-doctor.schema.json` and match the config’s `platform`. Use TypeScript for plugins, functions and additional adapters.

## Build trends

Save each scan in its own directory. Single and batch scans accept optional build labels. Pass at least two JSON reports from one platform to `trend`. It reads local files without loading the project configuration.

```sh
pnpm exec mp-doctor dist/build/mp-weixin -r json --include-file-sizes \
  --build-commit abc123 --build-time 2026-06-01T08:00:00Z \
  --build-version 1.10 --report-dir reports/third
pnpm exec mp-doctor trend first.json second.json reports/third/report.json
pnpm exec mp-doctor trend first.json second.json reports/third/report.json --by time --html > trend.html
```

The default `--by input` preserves file order, including for older reports. `--by commit` preserves that order and labels revisions. `--by time` sorts ISO timestamps with time zones by instant. `--by version` uses natural numeric ordering (1.9 before 1.10). Ties retain input order. Every report needs the selected field. Choose either `--json` for structured history or `--html` for a searchable offline page.

## Compare builds

Save both scans as JSON, then compare them in chronological order. The two reports must use the same platform.

```sh
pnpm exec mp-doctor build/old -r json --include-file-sizes --report-dir reports/old
pnpm exec mp-doctor build/new -r json --include-file-sizes --report-dir reports/new
pnpm exec mp-doctor compare reports/old/report.json reports/new/report.json
pnpm exec mp-doctor compare reports/old/report.json reports/new/report.json --html > comparison.html
```

Use `--json` for structured changes. The command reads only the two files. Without limits, a successful comparison exits with code 0 even if new risks appear. See [Reports](./reports#report-comparison) for matching and filtering.

Use `--markdown` for a [GitHub Actions job summary](./baseline#github-actions-comparison). Choose one of `--markdown`, `--html` or `--json`. Markdown shows up to 50 rows per table, with failed checks first. JSON includes a `checks` array when limits are evaluated.

| Option                    | Measurement                               |
| ------------------------- | ----------------------------------------- |
| `--max-new-errors`        | Added errors                              |
| `--max-new-warnings`      | Added warnings                            |
| `--max-main-growth`       | Main package growth                       |
| `--max-subpackage-growth` | Growth of each subpackage independently   |
| `--max-file-growth`       | Growth per build-relative file path       |
| `--max-dependency-growth` | Growth per emitted npm package name       |
| `--max-total-growth`      | Change in total bytes across all packages |

Counts are nonnegative integers. Changes in severity stay in `changed` and do not contribute to added counts. For sizes, use bytes or binary units such as `20KB`, `0.5MiB` and `1GB` (1 KB = 1,024 B). Absolute limits must resolve to whole bytes. A percentage such as `2.5%` uses the corresponding previous size, rounded down to whole bytes. New packages start at zero, so any positive growth exceeds a percentage limit. Equality passes. Exceeding any limit prints the result and exits with 1. Invalid limits or reports exit with 2.

Repeat file, dependency or subpackage flags to combine a default limit and exact `name=limit` overrides. With only named limits, only matching entries are checked. The last equals sign separates the name from the limit. Duplicate names or repeated defaults return 2. New entries start at zero bytes. File checks require `--include-file-sizes` on both scans. Dependency checks require `sizeAnalysis.dependencies` in both reports. A missing inventory returns 2.

```sh
pnpm exec mp-doctor compare previous.json current.json --markdown \
  --max-file-growth 32KiB --max-file-growth 'common/vendor.js=8KiB' \
  --max-dependency-growth 5% --max-dependency-growth '@demo/ui=16KiB' \
  --max-subpackage-growth 'shop=2%'
```

## Trace a file

```sh
pnpm exec mp-doctor why common/vendor.js dist/build/mp-weixin
pnpm exec mp-doctor -r json --include-references
pnpm exec mp-doctor why common/vendor.js --from reports/mp-doctor/report.json --json
```

Pass the target relative to the build directory. A live query accepts `--platform` and `--config`, collects static references and skips baseline and report writes. With `--from`, the saved report must contain `references`. This mode skips config and build access.

Each arrow shows the reference kind and zero-based UTF-16 offset in the referring file. Paths stop at a file with no incoming references, a cycle or the depth limit. Use `--limit` (default 50 paths) and `--max-depth` (default 100 edges per path) to bound the search. An empty result means the graph has no incoming static references for that path.

## Scan multiple platforms

```sh
pnpm exec mp-doctor batch mp-weixin mp-toutiao mp-alipay mp-qq mp-baidu mp-xhs -r console,json
pnpm exec mp-doctor batch mp-weixin mp-alipay --out-dir 'build/{platform}' --wechat 2.30.0 --alipay 2.7.0 -r json --report-dir reports
```

List each platform once. Each adapter uses its default build directory unless you set `outDir` or `--out-dir`. A literal directory applies to every scan. The batch replaces `{platform}` in paths and appends the platform name to a report directory without that placeholder. File reports default to `reports/mp-doctor/{platform}`.

The CLI shares browser targets, presets and rule settings and sends each base library version to its platform. Use [runBatch](../api/#batch-scans) for separate rule settings. The batch runs in order and supports a [shared baseline](./baseline). If any scan reaches its failure threshold, the CLI finishes the remaining scans and exits with code 1. Input errors stop the batch with code 2. A scan exception stops it with code 3.
