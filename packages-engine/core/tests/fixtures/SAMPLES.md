# WeChat build samples

The fixtures retain the generated app manifest and page files from single-page production builds. Preserve the emitted scripts verbatim because the tests check generated columns. The test supplies empty files for framework runtime and shared template paths so reference resolution works without vendoring runtime bundles.

- `uni` was built with `@dcloudio/vite-plugin-uni` 3.0.0-alpha-5040120261219001, Vue 3.4.21 and Vite 5.2.8 using `uni build -p mp-weixin`. The page renders its title and assigns it to `document.title` in `onLoad`.
- `taro` was built with Taro 4.3.3, React 18.3.1 and Vite 4.5.14 using `taro build --type weapp`. The page renders a View and calls `wx.getWindowInfo()` in `useLoad`. The recursive component manifest comes from the same build.
- The native case uses the tracked files under `playground/wechat/build`.
- `mpx` was built with `@mpxjs/core` and `@mpxjs/webpack-plugin` 2.11.3, webpack 5.98.0 in production mode, WeChat target and a separate vendor chunk. The page renders Home and calls `wx.getWindowInfo()` in `onLoad`. Compilation removes a `document.title` assignment guarded by `__mpx_mode__ === 'web'`. The page retains the injected chunk registration and module initialization.

Run `MP_DOCTOR_PROFILE=1 pnpm run test packages-engine/core/tests/artifacts.test.ts --reporter=verbose` to log the first scan of each sample. The elapsed time covers the analyzer only. RSS measures the entire test process immediately after that scan, including previously loaded modules. Keep these machine-dependent values out of the diagnostic snapshots.

The `mpx-analysis` page was built separately with Mpx 2.11.3, webpack 5.98.0, the same production settings and `--devtool source-map`. Its embedded page source exercises destructured host calls, a returned request task, a Promise callback, an object copy, an early return and a shadowed host. The test inserts an identity map before the original webpack map to compare one-stage and two-stage locations for the same generated code.
