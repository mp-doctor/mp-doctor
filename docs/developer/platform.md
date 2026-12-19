# Platform adapters

The main package includes WeChat (`mp-weixin`, the default), [Douyin](../platforms/douyin) (`mp-toutiao`), [Alipay](../platforms/alipay) (`mp-alipay`), [QQ](../platforms/qq) (`mp-qq`), [Baidu](../platforms/baidu) (`mp-baidu`) and [Xiaohongshu](../platforms/xhs) (`mp-xhs`). Register additional adapters in the `platforms` array in `mp-doctor.config.ts` and select one by name with `platform`. Registrations apply only to that configuration. Duplicate names, unknown platforms and mismatched target keys fail before scanning.

## Register a sample platform

Save this example as `mp-doctor.config.ts`. The sample adapter checks the minimum runtime version for a host API.

```ts
import { defineConfig } from 'mp-doctor'
import type { PlatformAdapter } from 'mp-doctor'

const demo: PlatformAdapter = {
  name: 'demo',
  defaultOutDir: 'build/demo',
  extensions: { scripts: ['.demo'] },
  target: 'demoBaseLibrary',
  host: {
    global: 'demo',
    versions: { ping: '2.1' },
    rule: 'demo/api',
  },
  rules: {
    'demo/api': {
      meta: {
        name: 'api',
        category: 'compatibility',
        description: 'Demo API',
        suggestion: 'Check the minimum runtime version.',
      },
    },
  },
}

export default defineConfig({
  platforms: [demo],
  platform: 'demo',
  targets: { demoBaseLibrary: '2.0' },
})
```

Put `demo.ping()` in `build/demo/app.demo` and run the following commands. The target runtime is `2.0` and the API requires `2.1`, so the report includes a `demo/api` warning at line 1, column 6.

```sh
pnpm exec mp-doctor validate --platform demo
pnpm exec mp-doctor rules demo/api --platform demo
pnpm exec mp-doctor --platform demo -r console,json
```

Use `host.globalVersions` to describe globals in the logic layer. For example, `{ fetch: '2.10', document: false }` makes `fetch` available from base library 2.10 and marks `document` as unavailable at every version. Without a base library target, the result for `fetch` is `unknown`. Omit globals whose availability is undocumented.

### Built-in host globals

All six adapters treat `window`, `document`, `navigator` and `localStorage` as unavailable in native Mini Program logic scripts. The report records `unsupported` with a `null` minimum version. Local bindings are skipped and `typeof` probes default to `info`. The template component `<navigator>` is checked separately.

[Baidu](https://smartprogram.baidu.com/docs/develop/framework/devjs/) explicitly lists all four objects. The other entries follow the browser environment restrictions described by [WeChat](https://developers.weixin.qq.com/miniprogram/dev/framework/quickstart/), [Douyin](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/tutorial/miniapp-framework/introduction), [Alipay](https://opendocs.alipay.com/mini/framework/overview), [QQ](https://q.qq.com/wiki/develop/miniprogram/frame/logic/) and [Xiaohongshu](https://miniapp.xiaohongshu.com/doc/DC026595).

WeChat also marks native `fetch` as `unsupported`. Use [`wx.request`](https://developers.weixin.qq.com/miniprogram/dev/api/network/request/wx.request.html) or a [Fetch polyfill](https://github.com/baoxingzeng/miniprogram-fetch-stream). Use [device sampling](./runtime-probe) to check `fetch` on other platforms and `TextEncoder`, `TextDecoder`, `AbortController`, `URL` and `structuredClone` on all six platforms. Support stays `unknown` until both mobile systems agree at the exact target version.

The platform's `api-version` rule checks direct calls to the following global functions. The versions describe plugin API requirements only. Use `requireMiniProgram()` inside a plugin. Enabling `ignoreGuarded` skips protected calls.

| Platform and source                                                                                                  | Global function                 | Minimum base library |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------- | -------------------- |
| [WeChat](https://developers.weixin.qq.com/miniprogram/dev/framework/plugin/)                                         | `requirePlugin`                 | `1.9.6`              |
| [WeChat](https://developers.weixin.qq.com/miniprogram/dev/reference/api/requireMiniProgram.html)                     | `requireMiniProgram`            | `2.11.1`             |
| [Alipay](https://opendocs.alipay.com/mini/plugin/plugin-usage)                                                       | `requirePlugin`                 | `1.22.4`             |
| [Alipay](https://opendocs.alipay.com/mini/plugin/plugin-usage)                                                       | `requireMiniProgram`            | `2.7.7`              |
| [Douyin](https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/industry-plugin/industry-plugin-use) | `requirePlugin`, `importPlugin` | `3.49.0`             |

## Share the configuration

The CLI loads the configuration file automatically. Pass the same configuration explicitly to the Node.js API and bundler plugins.

```ts
import { analyze, resolveConfig, run } from 'mp-doctor'
import doctor from 'mp-doctor/vite'
import config from './mp-doctor.config.ts'

const { adapter } = resolveConfig(config)
const report = analyze(config)
console.log(adapter.name, report.platform)
run({ ...config, reports: ['json'] })
export default { plugins: [doctor(config)] }
```

Each scan uses the selected platform's extensions, host API, rules and presets. An explicit output directory takes precedence over the bundler output directory, followed by the adapter's `defaultOutDir`. You can set `ios` and `chrome` alongside the version key declared in `target`.

Use `host.probe` for a capability check method. The synchronous `setup` hook receives the file index, text reader and targets. Return `owner`, `resolve` and `check` for package boundaries, `inspect` and `selector` for file checks and `end` for aggregate checks. Keep mutable state inside `setup`.

Return `canReferencePackage(from, to)` from `setup` to check whether a source package may load files from a destination package. Both arguments are roots, with an empty string for the main package. Size analysis uses this policy after migration and when sharing assets. Omitting it requires manual review for moves and restricts merges to the same root.

Return `hostCall(file, method, call, emit)` to inspect direct and aliased calls on `host.global` during the shared JavaScript traversal. The hook receives the decoded method name and the original Yuku call expression, including calls absent from `host.versions`. Local bindings that shadow the host and dynamic method names are skipped. Treat the AST as read-only and call `emit` synchronously to preserve the execution phase.

The scanner follows stable aliases, destructured declarations, a single unconditional assignment to an uninitialized variable, and selected function returns. A detached call such as `(0, wx.getWindowInfo)()` is reported at the invoked property. When a Promise callback or multiple return paths supply a receiver, all possible successful paths must agree. For example, `Promise.race([wx, other])` leaves the receiver unknown. Static object copies are recognized for `Object.assign`, selected Babel and SWC runtime imports and esbuild property copy loops. The scanner skips ambiguous overrides.

After resolving a method in `host.instanceVersions`, the analyzer calls `instanceCall(method, offset, emit)` synchronously. The method key is canonical, for example `request().onChunkReceived`. The offset points to the method or alias at the call site.

Use `context.events` in `setup` to see the event IDs subscribed to by enabled rules, including rules registered under a different name. Return `inspectKinds: ['json', 'template']` to limit `inspect` to those files. Omitting `inspectKinds` preserves checks on every successfully parsed file. Provide `check` only when static references are needed and `selector` for selector checks. Keep `owner` available even for size-only scans.

Use `context.isRuleEnabled?.(id, file)` to check whether another rule already handles a diagnostic for a given build-relative path. This check applies file overrides before evaluating ignores. Manually constructed contexts can omit this function.

For metadata-only adapter entries like the example above, the scanner subscribes to the event with the same rule ID. New adapters can use `defineSharedRule('demo/api', { meta })` from `@mp-doctor/rules` to declare that subscription explicitly and run the [rule tester](./create-rule.md) independently. Rules with `create` declare their own hooks and subscriptions.

## Incremental scans

Call `createIncrementalAnalyzer(adapter)` from `@mp-doctor/core` once and reuse the returned function across builds. Bundler plugins do this automatically. Adapters default to full scans.

Implement `cacheDependencies(filename, kind)` only for files whose hooks can be skipped without affecting other checks. Return an array of implicit input paths relative to the output directory, or `undefined` to visit the file every time. The scanner tracks the file and its adjacent or explicitly linked source map automatically. Call `context.dependOn?.(path)` during file analysis for each dynamic dependency, including missing candidates that could change resolution. If a new file could affect the current result and its path is unknown, call `context.skipFileCache?.()` during the visit. Other files remain eligible for reuse. Keep hooks that populate shared state active on every scan.

## Custom entry points

The first argument to `analyze`, `resolveConfig` and `resolvePlatform` from `@mp-doctor/core` accepts a single adapter or a nonempty list. Use `runCli([demo])` from `@mp-doctor/cli` or `createMpDoctor([demo])` from `@mp-doctor/unplugin` for a custom CLI or bundler integration. The first adapter is the default for that entry point. Project configuration can add more adapters through `platforms`. Register each name only once.

## Compatibility inventory

After running a platform updater, use `pnpm compat:diff` to inspect additions, removals and threshold changes against HEAD. Review the sources, then run `pnpm compat:update` to record sources, UTC data change dates, counts and digests in `scripts/compatibility.json`. CI verifies this inventory offline with `pnpm compat:check`. Both inventory commands write itemized results to `output/compatibility.json`.

`scripts/catalog.json` stores reviewed directory snapshots. The WeChat and Douyin updaters refresh recognized method names. Maintain the Alipay, QQ and Baidu snapshots using official Markdown filenames, API index links and navigation labels respectively. Xiaohongshu uses selected articles, so its gap count is `null`. The `missingVersion` list includes indexed names absent from local threshold tables, including first-release features.

Registry tests exercise each listed call, its diagnostic location and a shadowed host. The separate `missingExample` list tracks entries without literal calls in platform test files. Aliases and generated cases fall outside this count.
