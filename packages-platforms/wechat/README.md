# @mp-doctor/platform-wechat

English | [简体中文](./README.zh-CN.md)

WeChat Mini Program platform adapter for MP Doctor.

```sh
pnpm add -D @mp-doctor/platform-wechat
```

The recommended preset checks page registration, entry pages, tab bar pages and icons, preload targets and static navigation in scripts and WXML. See [WeChat page checks](https://mp-doctor.ntnyq.dev/config/rules#wechat-page-checks).

The recommended preset also checks external and inline WXS modules, Skyline layout declarations and WXSS selectors. See [WeChat Mini Programs](https://mp-doctor.ntnyq.dev/platforms/wechat).

Configure `wechat/main-package-size` and `wechat/total-package-size` with independent `maxBytes` values for the main package and the combined build.

`wechat/invalid-component` checks local `usingComponents` entries for matching `.js`, `.json` and `.wxml` files and `"component": true`. It points to the declaration and links invalid configuration as a related location. Plugin URLs and the `view` placeholder are skipped. When `wechat/missing-reference` is active, it handles missing scripts.

The optional `wechat/unused-component` rule flags potentially unused `usingComponents` keys. It checks the matching WXML, static `include` and `import` targets and `generic:*` bindings. Local names shadow global declarations. It skips plugin URLs, `view`, components used as `componentPlaceholder` fallbacks and local declarations without a matching template. Check dynamic usage before removal.

The optional `wechat/image-mode` rule flags built-in `<image>` tags when `mode` is missing, blank or explicitly set to `scaleToFill`.

`wechat/deprecated-api` warns about deprecated methods on `wx` and recognized instances such as `wx.createMapContext().translateMarker`. Findings include the deprecation version, official API link and any documented replacements. For example, `wx.chooseImage` was deprecated in base library `2.21.0` in favor of `wx.chooseMedia`. Capability guards and minimum targets leave this warning unchanged.

[Documentation](https://mp-doctor.ntnyq.dev/)
