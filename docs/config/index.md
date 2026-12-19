# Configuration

The CLI loads the first `mp-doctor.config` file in the current directory with extension `.ts`, `.js`, `.mjs`, `.mts`, `.cjs` or `.json`. Use `defineConfig` for TypeScript completion.

Run `init --json --platform mp-qq` to generate `mp-doctor.config.json` and a local `mp-doctor.schema.json`. Editors suggest target keys, presets, rules and options for that platform. After upgrading or changing platforms, refresh the schema with `mp-doctor schema --platform mp-qq > mp-doctor.schema.json` and match the config’s `platform`. Use TypeScript for plugins, functions and additional adapters.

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

| Option                                  | Behavior                                                                                                                                                                                                                                                                                  |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`, `outDir`                        | Resolve paths from the project root. The adapter provides the default output directory.                                                                                                                                                                                                   |
| `platform`, `platforms`                 | Select a platform and register [additional adapters](../developer/platform). Built-ins are `mp-weixin` (default), [`mp-toutiao`](../platforms/douyin), [`mp-alipay`](../platforms/alipay), [`mp-qq`](../platforms/qq), [`mp-baidu`](../platforms/baidu) and [`mp-xhs`](../platforms/xhs). |
| `exclude`                               | Glob patterns relative to the output. Excluded files still resolve as references.                                                                                                                                                                                                         |
| `overrides`, `ignores`                  | [Adjust rule levels and suppress findings by generated path](./rules#file-overrides-and-ignores).                                                                                                                                                                                         |
| `targets`                               | Minimum versions for `ios`, `chrome` and the selected platform’s target key.                                                                                                                                                                                                              |
| `browserslist`                          | Query string or array. The lowest iOS Safari and Chrome versions are used. Explicit targets win.                                                                                                                                                                                          |
| `extends`, `plugins`, `rules`           | [Choose presets and configure rules](./rules).                                                                                                                                                                                                                                            |
| `customRules`                           | Legacy synchronous text checks with a `custom/` ID.                                                                                                                                                                                                                                       |
| `maxPackageBytes`                       | Optional byte limit applied independently to each package.                                                                                                                                                                                                                                |
| `reports`, `reportDir`, `reportOptions` | [Output formats, location and filters](../guide/reports).                                                                                                                                                                                                                                 |
| `baseline`, `updateBaseline`, `failOn`  | [Compare existing findings and control failure](../guide/baseline).                                                                                                                                                                                                                       |

A query such as `ios_saf >= 15, Chrome >= 80` selects the lower end of version ranges. Queries without `ios_saf`, `chrome` or `and_chr` fail validation.
