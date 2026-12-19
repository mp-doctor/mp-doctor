# @mp-doctor/presets

English | [简体中文](./README.zh-CN.md)

Shared rule presets for MP Doctor.

```sh
pnpm add -D @mp-doctor/presets
```

Use `production` for release checks, `size` for size budgets, unused assets and duplicate dependencies, and `legacy` for syntax and compatibility checks against your configured targets.

The `size` preset uses `mp/multiple-dependency-versions` to compare emitted npm manifests and `mp/duplicate-script` to find identical nonempty scripts. Enable `mp/unused-page` and `mp/unused-style` to check unreachable pages and potentially unused style classes.

[Documentation](https://mp-doctor.ntnyq.dev/)
