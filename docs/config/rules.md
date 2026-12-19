# Presets and rules

The default `recommended` preset includes the current platform. `all` adds opt-in rules and `strict` sets every built-in rule to error. `compatibility`, `performance` and `quality` select specific categories. Start with `extends: []` to enable individual rules only.

`recommended` and `all` select `customRules` at `warn` with automatic downgrades. `strict` selects them at `error` without downgrades. Enable plugin rules explicitly through a preset or a rule setting.

| Preset       | Scope                                                                                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `production` | Combines `quality` and `performance` for missing references, configuration errors, source maps and size budgets.                                                                       |
| `size`       | Adds `mp/unused-asset`, `mp/duplicate-script`, `mp/multiple-dependency-versions` and `mp/duplicate-dependency` to `performance`. These cross-file checks revisit files on every build. |
| `legacy`     | Combines `compatibility` with `parse/error`. Specify minimum supported versions with `targets` or `browserslist`.                                                                      |

Use `extends: ['production', 'legacy']` to check release artifacts and older runtimes together. All three presets retain default severities and automatic downgrades.

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  extends: ['recommended', 'performance'],
  rules: {
    'js/no-intl': 'error',
    'js/no-bigint': 'off',
    'wechat/api-version': ['warn', { ignoreGuarded: true }],
    'wechat/package-size': ['error', { maxBytes: 2097152 }],
    'wechat/main-package-size': ['error', { maxBytes: 1800 * 1024 }],
    'wechat/total-package-size': ['error', { maxBytes: 15 * 1024 * 1024 }],
    'mp/duplicate-asset': 'warn',
    'mp/asset-size': ['warn', { maxBytes: 512000 }],
  },
})
```

`defineConfig` infers rule settings for project overrides and inline presets from the selected platform and `plugins`. Rules without options accept only a severity. Keep plugin objects narrowly typed to get completion for namespaced IDs and individual fields. Use `satisfies ProjectConfig<typeof plugins>` to check a separate configuration object.

Presets apply from left to right. A later severity overrides an earlier severity and retains its parameters. A tuple merges its options with the rule defaults. User rules apply last. Invalid IDs and parameters fail before scanning.

Explicit levels are `off`, `info`, `warn` and `error`. The package limit takes precedence over `maxPackageBytes`. The asset check defaults to 500 KiB per file and excludes source maps.

## File overrides and ignores

Use `files` to match the primary generated path relative to `outDir`. Use `/` separators and Node.js POSIX glob patterns. Any listed pattern can match. Source map locations, related locations and package totals stay outside file matching.

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  exclude: ['fixtures/**'],
  rules: { 'js/no-intl': 'error' },
  overrides: [
    { files: ['**/miniprogram_npm/**'], rules: { 'js/no-intl': 'warn' } },
    { files: ['common/vendor.js'], rules: { 'js/no-intl': 'off' } },
  ],
  ignores: [
    {
      files: ['legacy/**'],
      rules: ['js/no-intl'],
      reason: 'Pending legacy module migration',
      expires: '2027-06-30',
    },
  ],
})
```

1. `exclude` skips file visits and size accounting. Excluded paths remain available for reference resolution.
2. `overrides` applies after presets and global rules. The last matching level for each rule wins. An explicit level bypasses automatic downgrades and keeps global parameters or rule defaults. Use `off` to drop a diagnostic or enable a rule just for matching files. Shared analysis still visits selected files.
3. `ignores` removes a diagnostic at the first unexpired match for both path and rule. The optional `reason` appears in reports. The optional `expires` date is valid through the end of that UTC day. Omit it for an indefinite exception.
4. `baseline` compares or saves the remaining risks. Previously recorded risks that are now ignored count as resolved. Only remaining new risks can trigger `failOn`.

The console and HTML show the total ignored count. JSON exposes `ignores` with one row per entry and rule. Each row includes the patterns, reason and expiration when supplied, a count and a status. `applied` means at least one finding was removed. `unused` means zero removals, including entries shadowed by an earlier match. `expired` leaves the finding eligible for later entries. These statuses do not trigger failure on their own. Display filters leave counts unchanged. SARIF run properties and the prompt JSON include the same audit rows.

## Size budgets and duplicate assets

`wechat/package-size` checks each package separately and uses the rule's `maxBytes` before the global `maxPackageBytes`. Set independent `maxBytes` values for `wechat/main-package-size` to check the main package and `wechat/total-package-size` to check the combined build. These two checks require explicit limits. A size equal to its limit passes. The example budgets are project settings.

Enable `mp/duplicate-asset` explicitly or through `performance`, `all` or `strict`. The scanner groups assets by length and computes SHA-256 digests of the original bytes only for equal-sized candidates. It skips empty files and source maps. Each extra copy is reported on line one with the first path in sorted scan order. Check subpackage isolation before sharing an asset across packages.

The `performance`, `all` and `strict` presets include four optional checks. `mp/large-script` and `mp/large-style` measure raw file sizes with limits of 500 KiB and 100 KiB. `mp/large-inline-asset` checks each Base64 data URL in text artifacts against a 10 KiB limit, counting encoded bytes including padding and excluding the prefix. Override each limit with `maxBytes`. `mp/source-map-in-package` reports selected `.map` files.

## Dependency checks

These rules are off by default. Set individual entries in `rules` to `warn` or use `all` or `strict`. The scanner revisits files to collect project-wide data. Exporting references with `reportOptions.includeReferences` is optional.

- `mp/multiple-dependency-versions` compares nonempty versions from installation-root `package.json` files. The manifest name takes precedence over the innermost install path. Scoped names work in pnpm stores, unpacked Yarn trees and encoded cnpm directories. Each version has one witness.
- `mp/duplicate-script` ignores a leading BOM, a trailing standalone source map directive, blank files and empty `Page({})`, `App({})` or `Component({})` registrations. Use `['warn', { minBytes: 256, ignoreRuntime: true }]` to omit scripts smaller than 256 bytes, `runtime.js` and runtime chunks with hexadecimal hashes. Defaults are `0` and `false`.
- `mp/unused-page` follows static navigation, share paths and known dynamic route prefixes from launch, tab and app entries. Set `['warn', { entries: 'campaign/index,shop/detail' }]` for external links. Separate paths with commas and include subpackage roots. Inferred paths stay out of the reference graph.
- `mp/unused-style` recognizes conditional classes, script prefixes and attributes declared in `externalClasses`. Components explicitly setting `component: true` and `styleIsolation: "isolated"` use local hints for sibling stylesheets unless their template imports or includes other markup. Other stylesheets use project-wide hints. Unrestricted bindings suppress findings in their scope.
- `mp/unused-asset` traces media and fonts from the app, registered pages and components. It preserves static links, interpolated paths, concatenated prefixes and known filenames after computed directories. Without resolved page entries it checks all selected text files. Review runtime-generated paths before deletion.
- `wechat/unused-component` checks global and local declarations on [WeChat](../platforms/wechat).
- `mp/circular-dependency` follows script, style, template and component dependencies. It reports the first reference and links the remaining locations, skipping navigation and asset links.
- `mp/duplicate-dependency` compares same-name installations under `miniprogram_npm` and `node_modules` across main and subpackage boundaries. It groups matching relative paths and file contents, including any retained `package.json` and its version, and skips source maps. Each group lists one location per package.

### Script and package analysis

- `mp/unused-script` reports scripts without an incoming reference from another file. Application, custom tab bar, registered page and component scripts are entries. Supply extra paths with `entries: 'worker.js,bootstrap.js'`. Set `includeDependencies: true` to include npm scripts.
- `mp/deep-dependency` measures the shortest static import or require path from any entry. The default `maxDepth` is 10 hops. The first edge beyond the limit links back to its path. It also accepts `entries`.
- `mp/large-dependency` sums each installation independently. Nested installs have their own totals. Source maps are excluded. The default `maxBytes` is 512000.
- `mp/main-package-dependency` suggests moving a main installation when exactly one subpackage references it directly and no other package does. Set `minBytes` to skip smaller installations. Review runtime imports before moving files.
- `mp/duplicate-style` and `mp/duplicate-template` compare complete nonblank text after BOM removal and link each copy to the original. Both accept `minBytes`, defaulting to 0.
- `mp/invalid-source-map` checks trailing local `sourceMappingURL` links and the structure of selected flat version 3 maps. Inline and remote URLs are skipped. Set `checkOrphans: false` to allow maps without a sibling or explicit reference. Local map parser failures already reported by `parse/error` appear once. `mp/source-map-in-package` separately checks whether maps are shipped.

## WeChat page checks

The recommended preset reports the following errors at the relevant declaration or navigation URL.

| Rule                          | Check                                                                                                   |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| `wechat/duplicate-page`       | A page is registered more than once across the main package and subpackages.                            |
| `wechat/invalid-entry-page`   | `entryPagePath` points to an unregistered page.                                                         |
| `wechat/invalid-tabbar`       | A tab bar page is unregistered or a local icon is missing.                                              |
| `wechat/invalid-preload-rule` | A preload trigger page or target package is unknown. Targets may use a package root, name or `__APP__`. |
| `wechat/unregistered-page`    | A static navigation URL refers to an unregistered page.                                                 |
| `wechat/invalid-tabbar-route` | A tab bar page is opened with `navigateTo` or `redirectTo`, or an ordinary page with `switchTab`.       |

The scanner checks direct calls to `wx.navigateTo`, `wx.redirectTo`, `wx.switchTab`, `wx.reLaunch` and the corresponding WXML `navigator` actions. It ignores query strings and fragments when matching pages. Relative URLs require a registered page as the source. Dynamic URLs, plugin addresses and jumps to other Mini Programs are skipped.

## Automatic severity downgrades

The recommended, category and `all` presets lower findings to `info` when a guard is present or the target already supports the feature. The strict presets keep their configured severity. Referencing a preset by name or passing the preset object gives the same result.

For a custom preset or a project's own `rules`, `autoDowngrade` defaults to `false`. Set it to `true` for all rules in that same object or list specific IDs, for example `autoDowngrade: ['wechat/api-version']`. Each ID must appear in the adjacent `rules` object. The last layer that sets a rule also sets its downgrade policy.

`mp-doctor print-config` outputs the merged `rules`, an `autoDowngrade` list and `extends: []` so loading the result skips the default preset. Supply the original `platforms`, `plugins` and `customRules` separately when reusing the JSON. Their functions cannot be serialized.

Browse the [rule reference](../rules/) or [create a plugin](../developer/create-rule).

Use `wechat/recommended` or `wechat/strict` to select only WeChat checks. For `mp-toutiao`, use `douyin/recommended` or `douyin/strict` to run only [Douyin checks](../platforms/douyin). For `mp-alipay`, use `alipay/recommended` or `alipay/strict` to run only [Alipay checks](../platforms/alipay). [QQ](../platforms/qq) provides `qq/recommended` and `qq/strict`. [Baidu](../platforms/baidu) provides `baidu/recommended` and `baidu/strict`. [Xiaohongshu](../platforms/xhs) provides `xhs/recommended` and `xhs/strict`.
