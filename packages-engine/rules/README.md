# @mp-doctor/rules

English | [简体中文](./README.zh-CN.md)

Cross-platform JavaScript, regular expression and style checks for MP Doctor.

```sh
pnpm add -D @mp-doctor/rules
```

Built-in method rules cover Array, String, Object, Map, Set, Promise and RegExp. Findings include target browser support and the matching core-js module. For example, `js/array-to-reversed` checks `Array.prototype.toReversed` and tracks `es.array.to-reversed`.

Use `defineSharedRule` to forward matches, or return `analyzer: createAnalyzer` and `matches` from a rule’s `create` hook to filter them. Pass the same factory reference to share a traversal.

Import `javascript`, `styles`, `exportIndex` and `requiredModules` from `@mp-doctor/rules/analyzers` for direct analysis. The root entry keeps these exports for compatibility.

Enable `mp/duplicate-asset` or the `performance` preset to compare equal-sized assets across packages. Empty files and source maps are skipped.

Enable `mp/unused-asset`, `mp/circular-dependency` and `mp/duplicate-dependency` to find potentially unused media, dependency cycles and repeated npm packages across build packages. The `all` and `strict` presets include these checks.

The `size` preset uses `mp/multiple-dependency-versions` to compare emitted npm manifests. `mp/duplicate-script` ignores trailing standalone source map directives and empty registration stubs. Set `minBytes` and `ignoreRuntime` to exclude small files and runtime chunks.

Enable `mp/unused-page` to follow share paths and dynamic route prefixes. Supply comma-separated external paths in `entries`. The optional `mp/unused-style` rule recognizes explicit style isolation, external classes and dynamic class prefixes.

Enable `mp/unused-script`, `mp/deep-dependency`, `mp/large-dependency`, `mp/main-package-dependency`, `mp/duplicate-style`, `mp/duplicate-template` and `mp/invalid-source-map` individually or through `all` or `strict`. Review dynamic entry points and runtime loading before moving or deleting files.

Compatibility rules check globals, top-level `await`, dynamic `import()`, private methods, optional catch bindings and inline regular expression modifiers. CSS checks cover custom and logical properties, sticky positioning, scroll snap, subgrid, anchor positioning and view transitions. Logical shorthands and longhands use separate compatibility records.

The `performance`, `all` and `strict` presets include four optional checks. `mp/large-script` and `mp/large-style` measure raw file sizes with limits of 500 KiB and 100 KiB. `mp/large-inline-asset` checks each Base64 data URL in text artifacts against a 10 KiB limit, counting encoded bytes including padding and excluding the prefix. Override each limit with `maxBytes`. `mp/source-map-in-package` reports selected `.map` files.

[Documentation](https://mp-doctor.ntnyq.dev/developer/create-rule)
