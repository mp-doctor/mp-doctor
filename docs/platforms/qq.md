# QQ Mini Programs

Select `mp-qq` in the CLI, Node.js API or bundler plugin. The default build directory is `dist/build/mp-qq`. Pass a different directory as the first CLI argument or set `outDir`.

```sh
pnpm exec mp-doctor --platform mp-qq --qq 1.14.0
pnpm exec mp-doctor rules qq/api-version --platform mp-qq
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-qq',
  targets: { qqBaseLibrary: '1.14.0', ios: '15', chrome: '90' },
  rules: { 'qq/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## Checks

The default preset runs common rules on JavaScript, QS, CSS and QSS alongside the platform rules below. Use `qq/recommended` or `qq/strict` for platform checks alone.

| Rule                                                        | Behavior                                                                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [qq/api-version](../rules/qq/api-version)                   | Checks calls on the global `qq`. Set `ignoreGuarded` to skip protected calls.                                                                     |
| [qq/component-version](../rules/qq/component-version)       | Checks native QML tags and static button `open-type` values, excluding components declared under the same name globally or locally.               |
| [qq/missing-reference](../rules/qq/missing-reference)       | Checks registered page scripts and templates, component scripts, local imports, template includes, QS and image paths.                            |
| [qq/cross-package](../rules/qq/cross-package)               | Checks static links against the main and independent package boundaries.                                                                          |
| [qq/duplicate-page](../rules/qq/duplicate-page)             | Reports repeated page paths after normalization across the main package and subpackages.                                                          |
| [qq/invalid-tabbar](../rules/qq/invalid-tabbar)             | Checks `pagePath` and local `iconPath` and `selectedIconPath` files in `tabBar.list`.                                                             |
| [qq/unregistered-page](../rules/qq/unregistered-page)       | Checks static destinations in global `qq` navigation calls and native `navigator` tags against registered pages.                                  |
| [qq/invalid-tabbar-route](../rules/qq/invalid-tabbar-route) | Checks the navigation method against the destination’s tab bar membership.                                                                        |
| [qq/invalid-component](../rules/qq/invalid-component)       | Checks local components for `.js`, `.json`, `.qml` and `"component": true`.                                                                       |
| [qq/package-size](../rules/qq/package-size)                 | Compares raw bytes of selected files in each package with `maxBytes`, falling back to `maxPackageBytes`. With both omitted it only measures size. |

The scanner resolves static paths in `<qs src="./util.qs"/>`. Relative navigation URLs resolve from registered page directories. Dynamic URLs and external links are skipped. Set `reportOptions.includeReferences` to export resolved references in JSON.

## Compatibility data

The scanner uses an offline table generated from the official QQ [API](https://q.qq.com/wiki/develop/miniprogram/API/) and [component](https://q.qq.com/wiki/develop/miniprogram/component/) references. It covers direct calls, native tags and [button actions](https://q.qq.com/wiki/develop/miniprogram/component/form/button.html). The updater skips parameter tables, deprecation notices and OS-specific requirements.

For example, [`qq.getPerformance()`](https://q.qq.com/wiki/develop/miniprogram/API/basic/performance.html) requires base library `1.48.0`. A lower `qqBaseLibrary` produces `unsupported`. The minimum or a higher version produces `supported`. Omitting the target produces `unknown` for known features. Unlisted features skip the version check.

Run `pnpm run update:qq` at the repository root, review `packages-platforms/qq/src/data/qq.json`, then run `pnpm run test packages-platforms/qq`. Missing entries or conflicting versions stop the update and leave the existing table intact.
