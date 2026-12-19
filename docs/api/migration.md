# Public API and type migration

## Choose the rule context

A text rule receives a file and returns matches. A plugin creates hooks once per scan and reports matches during each hook. Use type-only imports when annotating callbacks.

```ts
import type {
  CustomRuleContext,
  PluginRuleContext,
  RuleHooks,
} from '@mp-doctor/rule-sdk'

export function check({ code }: CustomRuleContext) {
  const offset = code.indexOf('debugger')
  return offset < 0 ? [] : [{ offset }]
}

export function create(
  context: PluginRuleContext<{ marker: string }>,
): RuleHooks {
  return {
    script(file) {
      const offset = file.code.indexOf(context.options.marker)
      if (offset >= 0) context.report({ offset })
    },
  }
}
```

Use `check` in `customRules[]` and `create` in a plugin rule with a validated string option named `marker`. Both offsets count UTF-16 code units from zero.

For shared syntax analysis, set `RuleHooks.analyzer` to an `AnalyzerFactory`. The session initializes each distinct factory once per scan. Its synchronous `FileAnalyzer` visits successfully parsed files matching its optional `kinds`, emits matches through `MatchEmitter` and records static references through `DependencyHandler`. Platform integrations may supply the factory through `PlatformContext.referenceAnalyzer`. For a single rule, use the file hooks directly.

## Deprecated aliases

Keep the original import path when migrating. These aliases remain available until a breaking release is scheduled.

| Import path                     | Alias                      | Replacement                                                       |
| ------------------------------- | -------------------------- | ----------------------------------------------------------------- |
| `mp-doctor`, `@mp-doctor/types` | `RuleContext`              | `CustomRuleContext`                                               |
| `@mp-doctor/rule-sdk`           | `RuleContext<T>`           | `PluginRuleContext<T>`                                            |
| All three                       | `SharedAnalyzer`           | `AnalyzerFactory`                                                 |
| `mp-doctor`, `@mp-doctor/types` | `Reporter`, `Emit`, `Link` | `ReportFormat`, `MatchEmitter`, `DependencyHandler`, respectively |

## Package entry points

Every package exports its root and `/package.json`. Import the following APIs by package name. Each bundler entry exports a default plugin factory.

| Package                                                   | Main APIs and subpaths                                                                                                                                                 |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mp-doctor`                                               | `defineConfig`, `resolveConfig`, `analyze`, `run`, batch variants, report and graph helpers, `platforms`, `MpDoctor`, public types and the seven bundler entries below |
| `@mp-doctor/types`                                        | Type contracts for configuration, rules, platforms, reports and builds                                                                                                 |
| `@mp-doctor/rule-sdk`                                     | `defineRule`, `defineRuleOptions`, `definePlugin`, `definePreset`, graph helpers, `/testing` for rule tests and `/runtime` for sessions and parsers                    |
| `@mp-doctor/rules`                                        | `rules`, `createAnalyzer`, `defineSharedRule`, `/analyzers` for script and style analysis                                                                              |
| `@mp-doctor/presets`                                      | `createPresets`                                                                                                                                                        |
| `@mp-doctor/core`                                         | Scans, incremental analysis, platform and configuration resolution, report parsers, comparisons, trends and reference graphs                                           |
| `@mp-doctor/platforms`                                    | Built-in registry `platforms`                                                                                                                                          |
| `@mp-doctor/platform-{wechat,douyin,alipay,qq,baidu,xhs}` | Six packages, each exporting its default adapter, the named adapter and `rules`                                                                                        |
| `@mp-doctor/cli`                                          | `runCli`                                                                                                                                                               |
| `@mp-doctor/reporter`                                     | `writeReport`, `formatComparison`, `formatTrend`                                                                                                                       |
| `@mp-doctor/unplugin`                                     | `MpDoctor`, `createMpDoctor`, `/vite`, `/rollup`, `/rolldown`, `/webpack`, `/rspack`, `/esbuild`, `/bun`                                                               |

See [saved reports](../guide/reports#schema) for JSON compatibility.

## Compatibility policy for 1.x

Install matching versions of the ESM packages. Use the declared entry points above and type-only imports for interfaces. Files under `dist`, private workspace helpers, console wording and HTML structure can change.

| Contract | What integrations can rely on                                                                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js  | `analyze` returns a report synchronously. `run` also writes configured reports. Read saved input through `parseReportSnapshot` before comparison or trend analysis.                   |
| Rule SDK | File hooks are synchronous. Match offsets count UTF-16 code units from zero. Report lines and columns start at one. Keep rule IDs stable for configuration and baselines.             |
| Adapters | Preserve the unique platform name, target key and default output directory. Return scan-local hooks from `setup`. Declare all implicit file inputs before enabling incremental reuse. |
| CLI      | Scripts can rely on the [exit codes](../guide/baseline) and documented flags. Use JSON for machine input. Check effective defaults with `mp-doctor print-config`.                     |

Removing an entry, requiring a new callback argument from callers, changing an existing field's meaning or dropping a supported Node.js line requires a major release. Minor releases may add optional fields, rules or adapters. Fixes and compatibility data updates can change findings. Compare one unchanged build with both versions before updating a baseline.

## Upgrade FAQ

**Why does the editor reject a new option?** Regenerate the draft-07 configuration schema with the project's installed CLI and active platform, then validate the configuration.

```sh
pnpm exec mp-doctor schema --platform mp-weixin > mp-doctor.schema.json
pnpm exec mp-doctor validate
pnpm exec mp-doctor print-config
```

**Why are file changes missing?** Both scans need `--include-file-sizes`. A missing inventory means the change is unknown. To compare reports without build labels, use `trend` in input order.

**Why did CI start failing?** Check the [exit code](../guide/baseline), then compare targets, presets and thresholds. A default scan uses `mp-weixin`, `dist/build/mp-weixin`, console output and `failOn: 'error'`. Use `--fail-on warn` to include new warnings.
