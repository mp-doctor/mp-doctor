# WeChat Mini Programs

The `mp-weixin` adapter scans JS and WXS, CSS and WXSS, WXML, JSON and assets. It reads `app.json` to resolve pages, global components, subpackages and independent package boundaries. The project configuration check compares numeric `libVersion` values with the target and reports explicitly disabled minification.

## Runtime compatibility

Browser support comes from MDN Browser Compatibility Data. For multiple targets the first applicable status wins in this order — `unsupported`, `partial`, `unknown`, `supported`. The WeChat base library is checked separately against locally bundled data. Version tables come from WeChat API typings and component documentation.

The scanner checks unshadowed `wx` calls and tracks returned objects such as `wx.request().onChunkReceived` through local aliases and function returns. The scanner recognizes some `typeof` tests, `wx.canIUse`, optional calls, conditional branches and early returns. Static imports and earlier top-level `require` statements can mark a core-js polyfill as loaded. Dynamic imports and other files do not establish that guarantee.

Findings distinguish module evaluation, app launch, page load and other functions. Calls on unknown receivers have medium confidence. Named exports and namespace imports help rule out unrelated methods.

[wechat/deprecated-api](../rules/wechat/deprecated-api) warns about deprecated methods on `wx` and recognized instances such as `wx.createMapContext().translateMarker`. Findings include the deprecation version, official API link and any documented replacements. For example, `wx.chooseImage` was deprecated in base library `2.21.0` in favor of `wx.chooseMedia`. Capability guards and minimum targets leave this warning unchanged.

Run `pnpm run update:wechat` to regenerate both `wechat.json` and `deprecated.json` from `miniprogram-api-typings`. The second table collects explicit versioned `@deprecated` annotations on direct and instance methods.

## Templates and styles

Static WXML values are more specific than attributes. Event prefixes are normalized, and local or global components shadow built-ins. Page renderer settings override the app default. Shared component templates are checked with their own renderer settings.

For `card.wxss`, the selector check reads `card.json` on demand. Excluding the JSON file skips its own diagnostics and size while preserving the component declaration. Incremental scans recheck the stylesheet when the declaration changes.

CSS checks cover selectors, color functions, layout and viewport units. Component WXSS has additional selector restrictions. Local references in templates and styles are resolved against the artifact tree. Verify device-specific rendering on a real device.

`wechat/invalid-component` checks local `usingComponents` entries for matching `.js`, `.json` and `.wxml` files and `"component": true`. It points to the declaration and links invalid configuration as a related location. Plugin URLs and the `view` placeholder are skipped. When `wechat/missing-reference` is active, it handles missing scripts.

The optional `wechat/unused-component` rule flags potentially unused `usingComponents` keys. It checks the matching WXML, static `include` and `import` targets and `generic:*` bindings. Local names shadow global declarations. It skips plugin URLs, `view`, components used as `componentPlaceholder` fallbacks and local declarations without a matching template. Check dynamic usage before removal.

## Image scaling

The optional [wechat/image-mode](../rules/wechat/image-mode) rule flags built-in `<image>` tags when `mode` is missing, blank or explicitly set to `scaleToFill`.

The default `scaleToFill` mode stretches the image when its aspect ratio differs from the container’s. Use `aspectFit` to show a complete QR code or `aspectFill` to crop an avatar. Use `widthFix` or `heightFix` to keep one dimension fixed.

The `recommended` preset leaves this rule off. Add `'wechat/image-mode': 'warn'` to `rules` to enable it. If explicit stretching is intentional, use `'wechat/image-mode': ['warn', { checkScaleToFill: false }]` to check only missing or blank modes.

The rule skips dynamic bindings, custom components named `image` and templates under `node_modules`, `node-modules` and `miniprogram_npm`.

## WXS syntax

[wechat/wxs-syntax](../rules/wechat/wxs-syntax) reports errors in standalone `.wxs` files and inline `<wxs>` modules. Inline diagnostics point to the original WXML line and column. An external module referenced by `src` is checked in its own file.

Checks include `let`, `const`, arrow functions, destructuring, spread, template literals, classes, ES modules, optional chaining, regular expression literals and `new`. Use `var`, ordinary functions and `module.exports`. For dates and regular expressions use the [WXS factories](https://developers.weixin.qq.com/miniprogram/dev/reference/wxs/06datatype.html) `getDate` and `getRegExp`.

## Skyline WXSS

[wechat/skyline-style](../rules/wechat/skyline-style) warns about static layout declarations such as `display: grid`, `position: sticky`, floats and clearing. [wechat/unsupported-selector](../rules/wechat/unsupported-selector) warns about universal and attribute selectors. See the [Skyline WXSS support tables](https://developers.weixin.qq.com/miniprogram/dev/framework/runtime/skyline/wxss.html).

Both checks require a known Skyline renderer. The scanner reads `app.json` for `app.wxss` and registered pages, including subpackages. The page manifest takes precedence. Shared styles without their own renderer, WebView pages, dynamic values and plain CSS are skipped. Component selector restrictions apply independently.
