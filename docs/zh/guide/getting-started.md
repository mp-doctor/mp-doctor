# 快速开始

MP Doctor 静态分析小程序构建产物，检查 JavaScript、正则表达式、样式和宿主 API 的兼容性。内置适配器均检查页面注册、页面跳转、本地组件、文件引用、分包依赖和包体积。微信适配器还检查废弃 API、WXS 语法和 Skyline 样式。

需要 Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`。先用框架或开发者工具构建微信小程序，再指定包含 `app.json` 的目录。

```sh
pnpm add -D mp-doctor
pnpm exec mp-doctor dist/build/mp-weixin
```

默认平台为微信小程序。扫描[抖音小程序](https://mp-doctor.ntnyq.dev/zh/platforms/douyin)、[支付宝小程序](https://mp-doctor.ntnyq.dev/zh/platforms/alipay)、[QQ 小程序](https://mp-doctor.ntnyq.dev/zh/platforms/qq)、[百度智能小程序](https://mp-doctor.ntnyq.dev/zh/platforms/baidu)或[小红书小程序](https://mp-doctor.ntnyq.dev/zh/platforms/xhs)时，指定平台及对应的最低基础库版本。

```sh
pnpm exec mp-doctor --platform mp-toutiao --douyin 2.30.0
pnpm exec mp-doctor --platform mp-alipay --alipay 2.7.0
pnpm exec mp-doctor --platform mp-qq --qq 1.14.0
pnpm exec mp-doctor --platform mp-baidu --baidu 3.60.2
pnpm exec mp-doctor --platform mp-xhs --xhs 3.148.0
```

执行 `pnpm exec mp-doctor init` 生成配置文件。在 `mp-doctor.config.ts` 中填写项目最低支持版本。省略版本时，对应的兼容性状态为 `unknown`。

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

重新执行检查，打开 `reports/mp-doctor/index.html` 查看结果。参阅[报告](./reports)和[基线与 CI](./baseline)。
