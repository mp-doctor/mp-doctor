# Baidu Smart Programs

Select `mp-baidu` in the CLI, Node.js API or bundler plugin. The default build directory is `dist/build/mp-baidu`. Pass a different directory as the first CLI argument or set `outDir`.

```sh
pnpm exec mp-doctor --platform mp-baidu --baidu 3.60.2
pnpm exec mp-doctor rules baidu/api-version --platform mp-baidu
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-baidu',
  targets: { baiduBaseLibrary: '3.60.2', ios: '15', chrome: '90' },
  rules: { 'baidu/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## Checks

The default preset runs common rules on JavaScript, SJS and CSS alongside the platform rules below. Use `baidu/recommended` or `baidu/strict` for platform checks alone.

| Rule                                                              | Behavior                                                                                                                                          |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [baidu/api-version](../rules/baidu/api-version)                   | Checks calls on the global `swan`. Set `ignoreGuarded` to skip protected calls.                                                                   |
| [baidu/component-version](../rules/baidu/component-version)       | Checks SWAN tags, excluding components declared under the same name globally or locally.                                                          |
| [baidu/missing-reference](../rules/baidu/missing-reference)       | Checks registered page scripts and templates, component scripts, local imports, template includes, SJS and image paths.                           |
| [baidu/cross-package](../rules/baidu/cross-package)               | Checks static links against the main and independent package boundaries.                                                                          |
| [baidu/duplicate-page](../rules/baidu/duplicate-page)             | Reports repeated page paths after normalization across the main package and subpackages.                                                          |
| [baidu/invalid-tabbar](../rules/baidu/invalid-tabbar)             | Checks `pagePath` and local `iconPath` and `selectedIconPath` files in `tabBar.list`.                                                             |
| [baidu/unregistered-page](../rules/baidu/unregistered-page)       | Checks static destinations in global `swan` navigation calls and native `navigator` tags against registered pages.                                |
| [baidu/invalid-tabbar-route](../rules/baidu/invalid-tabbar-route) | Checks the navigation method against the destination’s tab bar membership.                                                                        |
| [baidu/invalid-component](../rules/baidu/invalid-component)       | Checks local components for `.js`, `.json`, `.swan` and `"component": true`.                                                                      |
| [baidu/package-size](../rules/baidu/package-size)                 | Compares raw bytes of selected files in each package with `maxBytes`, falling back to `maxPackageBytes`. With both omitted it only measures size. |

The scanner resolves static paths in `<import-sjs src="./util.sjs"/>` and `<filter src="./util.filter.js"/>`. Relative navigation URLs resolve from registered page directories. Dynamic URLs and external links are skipped. Set `reportOptions.includeReferences` to export resolved references in JSON.

## Compatibility data

The scanner uses an offline table generated from Baidu’s documentation for direct `swan` methods and native tags, including [login](https://smartprogram.baidu.com/docs/develop/component/login/) and [rich-text-input](https://smartprogram.baidu.com/docs/develop/component/formlist_rich-text-input/). The updater skips object properties, parameter tables and notes specific to events or rendering modes.

For example, [`swan.getPerformance()`](https://smartprogram.baidu.com/docs/develop/api/performance/swan-getPerformance/) requires base library `3.850.1`. A lower `baiduBaseLibrary` produces `unsupported`. The minimum or a higher version produces `supported`. Omitting the target produces `unknown` for known features. Unlisted features skip the version check.

Run `pnpm run update:baidu` at the repository root, review `packages-platforms/baidu/src/data/baidu.json`, then run `pnpm run test packages-platforms/baidu`. Missing entries or conflicting versions stop the update and leave the existing table intact.
