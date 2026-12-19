# Xiaohongshu Mini Programs

Select `mp-xhs` in the CLI, Node.js API or bundler plugin. The default build directory is `dist/build/mp-xhs`. Pass a different directory as the first CLI argument or set `outDir`.

```sh
pnpm exec mp-doctor --platform mp-xhs --xhs 3.148.0
pnpm exec mp-doctor rules xhs/api-version --platform mp-xhs
```

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  platform: 'mp-xhs',
  targets: { xhsBaseLibrary: '3.148.0', ios: '15', chrome: '90' },
  rules: { 'xhs/package-size': ['error', { maxBytes: 2097152 }] },
  reports: ['console', 'json'],
  reportDir: 'reports/mp-doctor/{platform}',
})
```

## Checks

The default preset runs common rules on JavaScript, SJS and CSS alongside the platform rules below. Use `xhs/recommended` or `xhs/strict` for platform checks alone.

| Rule                                                          | Behavior                                                                                                                                          |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [xhs/api-version](../rules/xhs/api-version)                   | Checks global `xhs` calls and methods on file managers and request tasks. Set `ignoreGuarded` to skip protected calls.                            |
| [xhs/component-version](../rules/xhs/component-version)       | Checks XHSML tags, excluding components declared under the same name globally or locally.                                                         |
| [xhs/missing-reference](../rules/xhs/missing-reference)       | Checks registered page scripts and templates, component scripts, local imports, template includes, SJS and image paths.                           |
| [xhs/cross-package](../rules/xhs/cross-package)               | Checks static links against the main and independent package boundaries.                                                                          |
| [xhs/duplicate-page](../rules/xhs/duplicate-page)             | Reports repeated page paths after normalization across the main package and subpackages.                                                          |
| [xhs/invalid-tabbar](../rules/xhs/invalid-tabbar)             | Checks `pagePath` and local `iconPath` and `selectedIconPath` files in `tabBar.list`.                                                             |
| [xhs/unregistered-page](../rules/xhs/unregistered-page)       | Checks static destinations in global `xhs` navigation calls and native `navigator` tags against registered pages.                                 |
| [xhs/invalid-tabbar-route](../rules/xhs/invalid-tabbar-route) | Checks the navigation method against the destination’s tab bar membership.                                                                        |
| [xhs/invalid-component](../rules/xhs/invalid-component)       | Checks local components for `.js`, `.json`, `.xhsml` and `"component": true`.                                                                     |
| [xhs/package-size](../rules/xhs/package-size)                 | Compares raw bytes of selected files in each package with `maxBytes`, falling back to `maxPackageBytes`. With both omitted it only measures size. |

The scanner resolves [XHSML imports and includes](https://miniapp.xiaohongshu.com/doc/DC528327), [SJS modules](https://miniapp.xiaohongshu.com/doc/DC525368) loaded with `<sjs src="./util.sjs"/>` and local images. Relative navigation URLs resolve from registered page directories. Dynamic URLs and external links are skipped. Set `reportOptions.includeReferences` to export resolved references in JSON.

[Ordinary subpackages](https://miniapp.xiaohongshu.com/doc/DC823161) can reference main package files. [Independent subpackages](https://miniapp.xiaohongshu.com/doc/DC957853) must contain their own dependencies. References from the main package into a subpackage or between subpackages trigger `xhs/cross-package`.

## Compatibility data

The scanner ships with an offline table. Set `xhsBaseLibrary` to the oldest base library your project supports. At `3.148.0`, [xhs.createInnerAudioContext](https://miniapp.xiaohongshu.com/doc/DC906776) is supported. [xhs.getRecorderManager](https://miniapp.xiaohongshu.com/doc/DC940547) requires `3.151.0` and triggers a warning. Without a target, known requirements have status `unknown`. Unlisted features skip the version check.

The table covers 12 global methods, 25 file manager methods, 5 request task methods and 8 native tags. [`video-player`](https://miniapp.xiaohongshu.com/doc/DC818836) requires `3.115.3`, [`canvas`](https://miniapp.xiaohongshu.com/doc/DC045922) requires `3.116.2`, and [`xhs.createReservation`](https://miniapp.xiaohongshu.com/doc/DC706465) requires `3.117.0`. [Livestream reservations, navigation and replay](https://miniapp.xiaohongshu.com/doc/DC975743) require `3.120.0`.

The scanner reports instance methods at the call site. At `3.125.4`, the file manager supports [readFileSync](https://miniapp.xiaohongshu.com/doc/DC966714). The request task method [onChunkReceived](https://miniapp.xiaohongshu.com/doc/DC473265) requires `3.133.0`. This requirement applies only to the instance method. The scanner follows direct calls, local aliases of instances and methods, and object destructuring with static keys, including renamed methods. It follows nested object and array patterns through local literals. A missing property or an explicit `undefined` selects the default at that level. The scanner skips reassigned bindings, dynamic keys and spreads that make the selected value uncertain.

A fallback function on the method marks the call as guarded. Set `ignoreGuarded: true` to exclude it. A default for the enclosing instance alone leaves the method check active.

```js
xhs.getFileSystemManager().readFileSync(path)
const task = xhs.request({ url, enableChunked: true })
const network = { task }
const {
  task: { onChunkReceived: listen = fallback },
} = network
listen(handleChunk)
```

The scanner follows instances and extracted methods across local JavaScript files. It supports default, named and namespace imports, explicit re-exports, `export *`, `export * as api`, and CommonJS modules using `require()`, `module.exports` and `exports.name`. Explicit exports take precedence. Star exports exclude the default export. The scanner follows repeated paths to the same named export once and skips conflicting origins and cycles without a definition.

Dynamic imports support `await` and chained `.then()` calls. Paths can be string literals, template literals without substitutions or stable local aliases of either. The scanner follows local aliases of the import promise and skips runtime-dependent paths and reassigned bindings.

Ordinary calls and Promise fulfillment handlers can share the same local or imported function. The scanner matches arguments by position and follows destructuring and parameter defaults. It reports a method call inside the function once when all known inputs resolve to the same instance and method. It skips conflicting inputs, unknown promises and arguments whose position depends on a spread.

The scanner evaluates each call separately. It follows expression bodies, ternary expressions, early returns, `if`/`else` and `switch` cases that return or fall through. All normal return paths must select the same method of the same instance. A path that throws supplies no return value. An empty return, a missing return or conflicting origins stop the trace.

The example below reports `xhs.request().abort` at `abort` in `page.js`. The other call to `select` passes an unrelated value.

```js
// select.js
export function select(label, { task }) {
  return task
}
```

```js
// page.js
import { select } from './select'

select('upload', { task: xhs.request({ url }) }).abort()
select('local', { task: other }).abort()
```

The scanner follows async functions, returned promises and the global `Promise.resolve()` through `await` and `.then()`. Awaiting a container does not unwrap promises stored in its properties.

For `Promise.all()` and `Promise.allSettled()`, the scanner matches static indices and array destructuring to the original input positions, including arrays imported from another file. A known rejection prevents `Promise.all()` from fulfilling. For `Promise.allSettled()`, each position is independent and only `value` carries the fulfilled result. The scanner skips dynamic indices and positions after a spread of unknown length.

```js
// tasks.js
export const inputs = [Promise.resolve(xhs.request({ url }))]
```

```js
// page.js
import { inputs } from './tasks'

Promise.all(inputs).then(([task]) => task.abort())
Promise.allSettled(inputs).then(([{ value: task }]) => task?.abort())
```

For `try` and `catch`, the scanner compares all normal returns. A `return` or `throw` in `finally` overrides the previous outcome on that path. A direct `await Promise.reject()` enters the nearest catch block. Returning the rejected promise directly passes the rejection to the caller.

A `.catch(recover)` or `.then(select, recover)` handler can supply a replacement value. Tracking continues when all possible fulfilled values identify the same instance and method. Rethrowing or returning a rejected promise adds no fulfilled value. The scanner skips ambiguous results and does not infer an instance from an error parameter. A successful `.finally()` preserves the original outcome, while a thrown error or rejected promise rejects the chain.

The scanner follows bundled calls such as `(0, helpers.use)(task)`. For `a ?? b`, `a || b` and `a && b`, both operands must resolve to the same origin before it reports an instance method.

Both paths in `selectTask` below return the same task. Each chain supplies its own input, and the scanner reports the method call once at `task.abort()` in `handlers.js`.

```js
// handlers.js
export async function selectTask({ network }) {
  const task = network.tasks[0]
  if (network.ready) return task
  return Promise.resolve(task)
}

export function stop(task) {
  task.abort()
}
```

```js
// page.js
import { selectTask, stop } from './handlers'

import('./api').then(selectTask).then(stop)
import('./network').then(selectTask).then(stop)
```

The following call reports the version requirement for `xhs.request().onChunkReceived` at `listen` in `page.js`.

```js
// network.js
export const network = { tasks: [xhs.request({ url, enableChunked: true })] }
```

```js
// api.js
export * from './network'
```

```js
// page.js
const { network } = await import('./api')

const {
  tasks: [{ onChunkReceived: listen }],
} = network
listen(handleChunk)
```

The updater reads selected API, component and template references, including [post-note-button](https://miniapp.xiaohongshu.com/doc/DC743133), [group-chat-card](https://miniapp.xiaohongshu.com/doc/DC532545) and [template](https://miniapp.xiaohongshu.com/doc/DC803600). Check IDE, client and compilation architecture requirements separately.

Review `releases` in `scripts/xhs.ts` against the [base library changelog](https://miniapp.xiaohongshu.com/doc/DC600298) and add new reference pages to `articles`. Run `pnpm run update:xhs` at the repository root, review `packages-platforms/xhs/src/data/xhs.json` and run `pnpm run test packages-platforms/xhs`. Missing or conflicting versions stop the update and preserve the previous table.
