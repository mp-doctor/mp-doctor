# Getting started

MP Doctor scans compiled mini program files for unsupported JavaScript, regular expressions, styles and host APIs. All built-in adapters check page registration, navigation, local components, file references, package boundaries and bundle size. WeChat checks also cover deprecated APIs, WXS syntax and Skyline styles.

Use Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`. First build the WeChat target with your framework or developer tools. Point MP Doctor at the directory containing `app.json`.

```sh
pnpm add -D mp-doctor
pnpm exec mp-doctor dist/build/mp-weixin
```

WeChat is the default. For [Douyin](https://mp-doctor.ntnyq.dev/platforms/douyin), [Alipay](https://mp-doctor.ntnyq.dev/platforms/alipay), [QQ](https://mp-doctor.ntnyq.dev/platforms/qq), [Baidu](https://mp-doctor.ntnyq.dev/platforms/baidu) and [Xiaohongshu](https://mp-doctor.ntnyq.dev/platforms/xhs), select the platform and its minimum base library version together.

```sh
pnpm exec mp-doctor --platform mp-toutiao --douyin 2.30.0
pnpm exec mp-doctor --platform mp-alipay --alipay 2.7.0
pnpm exec mp-doctor --platform mp-qq --qq 1.14.0
pnpm exec mp-doctor --platform mp-baidu --baidu 3.60.2
pnpm exec mp-doctor --platform mp-xhs --xhs 3.148.0
```

Run `pnpm exec mp-doctor init` to create a configuration file. Set the oldest supported versions in `mp-doctor.config.ts`. Without targets the scanner reports unknown compatibility for version-dependent features.

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  extends: ['recommended'],
  targets: { ios: '15.0', chrome: '80', wechatBaseLibrary: '2.30.0' },
  rules: { 'js/no-intl': 'error' },
  reports: ['console', 'html'],
  failOn: 'error',
})
```

Run the command again. Open `reports/mp-doctor/index.html` to inspect the findings. See [reports](./reports) and [CI](./baseline) for output and failure policies.
