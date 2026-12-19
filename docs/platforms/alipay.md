# Alipay Mini Programs

Select `mp-alipay` in the CLI, Node.js API or bundler plugin. The default build directory is `dist/build/mp-alipay`. Pass a different directory as the first CLI argument or set `outDir`.

```sh
pnpm exec mp-doctor --platform mp-alipay --alipay 2.7.0
pnpm exec mp-doctor rules alipay/api-version --platform mp-alipay
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-alipay',
  targets: { alipayBaseLibrary: '2.7.0', ios: '15', chrome: '90' },
  rules: { 'alipay/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## Checks

The default preset runs common rules on JavaScript, SJS, CSS and ACSS alongside the platform rules below. Use `alipay/recommended` or `alipay/strict` for platform checks alone.

| Rule                                                                | Behavior                                                                                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [alipay/api-version](../rules/alipay/api-version)                   | Checks calls on the global `my`. Set `ignoreGuarded` to skip protected calls.                                                                     |
| [alipay/component-version](../rules/alipay/component-version)       | Checks AXML tags, excluding components declared under the same name globally or locally.                                                          |
| [alipay/missing-reference](../rules/alipay/missing-reference)       | Checks registered page scripts and templates, component scripts, local imports, template includes, SJS and image paths.                           |
| [alipay/cross-package](../rules/alipay/cross-package)               | Reports links from the main package into a subpackage and links between subpackages.                                                              |
| [alipay/duplicate-page](../rules/alipay/duplicate-page)             | Reports repeated page paths after normalization across the main package and subpackages.                                                          |
| [alipay/invalid-tabbar](../rules/alipay/invalid-tabbar)             | Checks `pagePath` and local `icon` and `activeIcon` files in `tabBar.items`.                                                                      |
| [alipay/unregistered-page](../rules/alipay/unregistered-page)       | Checks static destinations in global `my` navigation calls and native `navigator` tags against registered pages.                                  |
| [alipay/invalid-tabbar-route](../rules/alipay/invalid-tabbar-route) | Checks the navigation method against the destination’s tab bar membership.                                                                        |
| [alipay/invalid-component](../rules/alipay/invalid-component)       | Checks local components for `.js`, `.json`, `.axml` and `"component": true`.                                                                      |
| [alipay/package-size](../rules/alipay/package-size)                 | Compares raw bytes of selected files in each package with `maxBytes`, falling back to `maxPackageBytes`. With both omitted it only measures size. |

The adapter reads `pages`, `subPackages` and `usingComponents` from compiled manifests. Each registered page needs a JavaScript file and an AXML template. A [subpackage](https://opendocs.alipay.com/mini/framework/subpackages) can reference its own files and main package files. The adapter reads `src` on `image`, `include` and `import`, and `from` on [`import-sjs`](https://opendocs.alipay.com/mini/framework/sjs). It skips dynamic paths and external URLs. Set `reportOptions.includeReferences` to export resolved links in JSON.

Use `switchTab` for tab bar pages and `navigateTo` or `redirectTo` for other pages. `reLaunch` accepts either kind. The scanner strips queries and fragments and resolves relative URLs only in registered page scripts and templates. It skips dynamic destinations, external URLs, shadowed host globals and custom components named `navigator`.

Component diagnostics point to the `usingComponents` declaration and link an incorrect component flag to its JSON file. Plugin URLs and the `view` placeholder are skipped. When `missing-reference` is enabled it handles missing component scripts once.

## Compatibility data

The scanner uses offline tables generated from the [Alipay documentation repository](https://github.com/AlipayDocs/open-docs/tree/main/mini). It includes direct `my` methods and built-in tags with one explicit minimum base library version. Client versions, individual attributes, nested APIs and requirements with separate thresholds for 1.x and 2.x are excluded. Without `alipayBaseLibrary`, known requirements have status `unknown`.

Run `pnpm run update:alipay` at the repository root, review `packages-platforms/alipay/src/data/alipay.json`, then run `pnpm run test packages-platforms/alipay`.
