# @mp-doctor/platform-wechat

[English](./README.md) | 简体中文

微信小程序平台适配器及兼容性数据。

```sh
pnpm add -D @mp-doctor/platform-wechat
```

推荐预设检查页面注册、启动页、tabBar 页面及图标、预下载目标，以及脚本和 WXML 中的静态跳转。详见[微信页面检查](https://mp-doctor.ntnyq.dev/zh/config/rules#微信页面检查)。

推荐预设还检查独立和内联 WXS 模块，以及 Skyline 的 WXSS 布局和选择器。详见[微信小程序](https://mp-doctor.ntnyq.dev/zh/platforms/wechat)。

分别为 `wechat/main-package-size` 和 `wechat/total-package-size` 配置 `maxBytes`，检查主包和全部包的体积。

`wechat/invalid-component` 检查 `usingComponents` 声明的本地组件。每个组件需要同路径的 `.js`、`.json` 和 `.wxml` 文件，配置中应设置 `"component": true`。诊断指向声明路径，配置错误会附带关联位置。插件地址和 `view` 占位符会跳过。若同时启用 `wechat/missing-reference`，缺少脚本时由该规则报告。

可选规则 `wechat/unused-component` 在 `usingComponents` 的键名处报告可能未使用的组件。检查范围包括同名 WXML、静态 `include` 和 `import` 引入的模板以及 `generic:*` 绑定。局部声明优先于同名全局声明。检查跳过插件地址、`view`、用作 `componentPlaceholder` 的组件以及缺少对应模板的局部声明。删除前请核对动态用法。

可选规则 `wechat/image-mode` 检查内置 `<image>` 的 `mode` 属性。启用后，规则会报告缺失、空白或显式设为 `scaleToFill` 的缩放模式。

`wechat/deprecated-api` 默认以 `warn` 报告全局 `wx` 对象和已识别实例上的废弃方法调用，例如 `wx.createMapContext().translateMarker`。诊断包含废弃时的基础库版本、官方文档链接和声明中列出的替代项。例如，`wx.chooseImage` 从基础库 `2.21.0` 起废弃，替代接口为 `wx.chooseMedia`。能力判断和最低目标版本不影响废弃提示。

[使用文档](https://mp-doctor.ntnyq.dev/zh/)
