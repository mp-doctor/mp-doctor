# Douyin Mini Programs

Select `mp-toutiao` in the CLI, Node.js API or bundler plugin. The default build directory is `dist/build/mp-toutiao`. Pass a different directory as the first CLI argument or set `outDir`.

```sh
pnpm exec mp-doctor --platform mp-toutiao --douyin 2.30.0
pnpm exec mp-doctor rules douyin/api-version --platform mp-toutiao
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-toutiao',
  targets: { douyinBaseLibrary: '2.30.0', ios: '15', chrome: '90' },
  rules: { 'douyin/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## Checks

The default preset runs common rules on JavaScript, SJS, CSS and TTSS alongside the platform rules below. Use `douyin/recommended` or `douyin/strict` for platform checks alone.

| Rule                                                                | Behavior                                                                                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [douyin/api-version](../rules/douyin/api-version)                   | Checks calls on the global `tt`. Set `ignoreGuarded` to skip protected calls.                                                                     |
| [douyin/component-version](../rules/douyin/component-version)       | Checks TTML tags, excluding components declared under the same name globally or locally.                                                          |
| [douyin/missing-reference](../rules/douyin/missing-reference)       | Checks registered page scripts and templates, component scripts, local imports, template includes, SJS and image paths.                           |
| [douyin/cross-package](../rules/douyin/cross-package)               | Checks static links against the main and independent package boundaries.                                                                          |
| [douyin/duplicate-page](../rules/douyin/duplicate-page)             | Reports repeated page paths after normalization across the main package and subpackages.                                                          |
| [douyin/invalid-tabbar](../rules/douyin/invalid-tabbar)             | Checks `pagePath` and local `iconPath` and `selectedIconPath` files in `tabBar.list`.                                                             |
| [douyin/unregistered-page](../rules/douyin/unregistered-page)       | Checks static destinations in global `tt` navigation calls and native `navigator` tags against registered pages.                                  |
| [douyin/invalid-tabbar-route](../rules/douyin/invalid-tabbar-route) | Checks the navigation method against the destination’s tab bar membership.                                                                        |
| [douyin/invalid-component](../rules/douyin/invalid-component)       | Checks local components for `.js`, `.json`, `.ttml` and `"component": true`.                                                                      |
| [douyin/package-size](../rules/douyin/package-size)                 | Compares raw bytes of selected files in each package with `maxBytes`, falling back to `maxPackageBytes`. With both omitted it only measures size. |

The scanner reads `pages`, `subPackages` or `subpackages`, and `usingComponents` from the compiled manifests. An [ordinary subpackage](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/tutorial/basic-ability/subpackages/basic) may use main package files. An [independent subpackage](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/tutorial/basic-ability/subpackages/independent) must contain its own dependencies. Static links into another subpackage are reported. Set `reportOptions.includeReferences` to export resolved references in JSON.

Use `switchTab` for tab bar pages and `navigateTo` or `redirectTo` for other pages. `reLaunch` accepts either kind. The scanner strips queries and fragments and resolves relative URLs only in registered page scripts and templates. It skips dynamic destinations, external URLs, shadowed host globals and custom components named `navigator`.

Component diagnostics point to the `usingComponents` declaration and link an incorrect component flag to its JSON file. Plugin URLs and the `view` placeholder are skipped. When `missing-reference` is enabled it handles missing component scripts once.

## Compatibility data

The scanner uses bundled versions from the [Douyin API list](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/api/overview) and [component index](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/component/overview/). The scanner checks camera and video context methods, plus selected attributes and events on native `camera`, `video` and `scroll-view` tags. For example, `bindrefresherrefresh` and `catch:refresherrefresh` share the same threshold. The updater skips initial 1.0.0 support and undocumented versions. Omit `douyinBaseLibrary` to report known requirements with status `unknown`.

Maintainers can run `pnpm run update:douyin` from the repository root, review the changes in `packages-platforms/douyin/src/data/douyin.json` and run `pnpm run test packages-platforms/douyin`.
