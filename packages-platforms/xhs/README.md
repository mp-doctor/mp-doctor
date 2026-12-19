# @mp-doctor/platform-xhs

English | [简体中文](./README.zh-CN.md)

Xiaohongshu Mini Program adapter for MP Doctor. The main package includes this adapter. Select it with `mp-doctor --platform mp-xhs --xhs 3.148.0`.

To use the adapter with the standalone engine, install both packages.

```sh
pnpm add -D @mp-doctor/core @mp-doctor/platform-xhs
```

```ts
import { analyze } from '@mp-doctor/core'
import { xhs } from '@mp-doctor/platform-xhs'

const report = analyze(xhs, {
  targets: { xhsBaseLibrary: '3.148.0' },
  rules: { 'xhs/package-size': ['error', { maxBytes: 2097152 }] },
})
```

The recommended preset checks duplicate pages, `tabBar.list` destinations and icons, static routes in `xhs` calls and native XHSML navigators, and local component declarations.

Set `xhsBaseLibrary` to check global APIs, file manager and request task methods, and native XHSML tags against the offline table. Instance checks follow direct chains, local aliases, nested object and array patterns, and destructured methods with defaults as long as the bindings are never reassigned. The scanner traces exported instances and methods across local ES modules and CommonJS files and reports version requirements at the call site. It follows `export *`, `export * as api`, `await import()` and chained `.then()` calls on dynamic imports with statically known paths. Fulfillment handlers can be inline, reused locally or imported from other files.

The scanner follows positional arguments, destructuring and parameter defaults for each call. It traces async results through `await` and `.then()`. The scanner follows conditional returns, `try/catch/finally` and recovery handlers in `.catch()` and `.then()` when all normal results lead to the same instance and method. Static indices and destructuring select individual results of `Promise.all()` and the `value` fields of `Promise.allSettled()`. A method call inside a shared function is reported once when all known inputs resolve to the same instance and method.

The scanner recognizes JavaScript, CSS, XHSML and SJS. See [Xiaohongshu Mini Programs](https://mp-doctor.ntnyq.dev/platforms/xhs) for configuration, version coverage and updates.
