# 微信小程序

| 类型        | 内容                                                                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JS、WXS     | 可选链、空值合并、逻辑赋值、私有字段、静态块、内置对象和方法、宿主 API、Day.js 时区插件引用                                                                                                                         |
| 正则表达式  | 正则字面量和静态 `RegExp` 构造参数中的 Unicode 属性转义、后行断言、命名捕获组及 `s`、`d`、`v` 标志                                                                                                                  |
| CSS、WXSS   | 颜色函数、同一规则内的 Flex gap、Grid、视口单位、滤镜、选择器、嵌套及容器查询等                                                                                                                                     |
| 微信 API    | 按 [微信官方类型声明](https://github.com/wechat-miniprogram/api-typings) 中标注的最低基础库版本检查直接调用和返回对象上的方法调用，例如 `wx.request().onChunkReceived`，识别部分 `wx.canIUse`、存在性判断和可选调用 |
| WXML        | 组件、属性、静态枚举值和事件所需的最低基础库版本，页面渲染引擎与组件的兼容性                                                                                                                                        |
| 项目配置    | 检查 `project.config.json` 中低于目标的数字调试版本和显式关闭的压缩选项                                                                                                                                             |
| JSON 和资源 | 页面脚本和模板、组件脚本、模板静态引用、样式中的 `@import` 和 `url()`、本地 WebP 文件、组件样式选择器                                                                                                               |
| 分包        | 读取 `app.json` 的 `subPackages` 或 `subpackages`，检查静态跨包引用、独立分包依赖和体积                                                                                                                             |

浏览器特性按 [MDN Browser Compatibility Data](https://github.com/mdn/browser-compat-data) 中的 Chrome 和 iOS Safari 版本估算。微信基础库单独比较。报告保留每个目标的结果，汇总状态按 `unsupported`、`partial`、`unknown`、`supported` 的顺序取第一项。省略相关目标或缺少数据时标记为 `unknown`。

默认将已支持的特性、识别到保护条件或备用声明的命中记为 `info`。同名 CSS 自定义属性的前一条声明不作为普通备用值。解析错误、WXS 语法错误、引用缺失、违规跨包引用和超过用户指定的包体积上限等问题记为 `error`。显式规则等级优先，包括已支持和已保护的特性。完整规则见 [规则表](../rules/)。

### JavaScript 调用与兼容实现

`phase` 标记脚本特性所在的执行阶段。模块顶层为 `module`，直接注册的 `App({ onLaunch() {} })` 和 `Page({ onLoad() {} })` 分别为 `app-launch` 和 `page-load`。立即执行函数沿用外层阶段，其他函数及嵌套回调标记为 `function`。分析基于产物中的语法结构，框架封装后的生命周期可能显示为普通函数。

能力判断支持 `typeof`、`wx.canIUse`、可选调用、短路表达式、条件分支和紧邻调用前的提前返回或抛错。对于支持的内置方法，`polyfill` 记录 [core-js-compat](https://github.com/zloirock/core-js/tree/master/packages/core-js-compat) 给出的模块名和需要补丁的浏览器。静态 `import` 及调用前同一文件内独立的顶层 `require('core-js/...')` 会将对应命中标为已保护，原生支持状态保持不变。动态注入、跨文件加载和 `core-js-pure` 不参与全局补丁判断。

无法推断接收者类型时，`items.at(-1)` 等调用标记为中等置信度。分析器会排除 ES 模块命名空间和本地 CommonJS 模块显式导出的同名方法。相邻的 `.js.map`、`.wxss.map` 等映射文件用于定位源文件，报告中的行列从 1 开始。嵌套依赖按路径中最内层的 `node_modules`、`node-modules` 或 `miniprogram_npm` 识别。

[wechat/deprecated-api](../rules/wechat/deprecated-api) 默认以 `warn` 报告全局 `wx` 对象和已识别实例上的废弃方法调用，例如 `wx.createMapContext().translateMarker`。诊断包含废弃时的基础库版本、官方文档链接和声明中列出的替代项。例如，`wx.chooseImage` 从基础库 `2.21.0` 起废弃，替代接口为 `wx.chooseMedia`。能力判断和最低目标版本不影响废弃提示。

运行 `pnpm run update:wechat` 可从 `miniprogram-api-typings` 重新生成最低版本表 `wechat.json` 和废弃 API 表 `deprecated.json`。后者收录直接方法和实例方法声明中带版本的 `@deprecated` 标记。

### 微信组件与项目配置

检查 `card.wxss` 的选择器时，扫描器按需读取 `card.json`。排除该 JSON 文件会跳过文件自身的诊断和体积统计，组件声明仍然生效。声明变化后，增量扫描会重新检查对应样式。

WXML 检查使用从[微信组件文档](https://developers.weixin.qq.com/miniprogram/dev/component/)生成的[本地数据表](https://github.com/mp-doctor/mp-doctor/blob/main/packages-platforms/wechat/src/data/wxml.json)，扫描时无需联网。版本表收录文档明确标注且高于 `1.0.0` 的条目。静态属性优先检查具体枚举值，例如 `button.open-type=chooseAvatar`。动态值仅检查属性本身。`bind`、`catch`、`capture-bind`、`capture-catch` 和 `mut-bind` 统一按对应事件检查。全局或局部 `usingComponents` 声明的同名标签跳过内置组件检查。

页面的 `renderer` 优先于 `app.json` 中的配置。明确指定 `skyline` 或 `webview` 时，检查文档仅列出另一种渲染引擎的组件。共享组件模板不继承页面渲染器。开发者工具的 `libVersion` 仅用于核对调试设置，最低目标由 `targets.wechatBaseLibrary` 指定。机型差异和运行时渲染效果仍需真机验证。

`wechat/invalid-component` 检查 `usingComponents` 声明的本地组件。每个组件需要同路径的 `.js`、`.json` 和 `.wxml` 文件，配置中应设置 `"component": true`。诊断指向声明路径，配置错误会附带关联位置。插件地址和 `view` 占位符会跳过。若同时启用 `wechat/missing-reference`，缺少脚本时由该规则报告。

可选规则 `wechat/unused-component` 在 `usingComponents` 的键名处报告可能未使用的组件。检查范围包括同名 WXML、静态 `include` 和 `import` 引入的模板以及 `generic:*` 绑定。局部声明优先于同名全局声明。检查跳过插件地址、`view`、用作 `componentPlaceholder` 的组件以及缺少对应模板的局部声明。删除前请核对动态用法。

### 图片缩放模式

可选规则 [wechat/image-mode](../rules/wechat/image-mode) 检查内置 `<image>` 的 `mode` 属性。启用后，规则会报告缺失、空白或显式设为 `scaleToFill` 的缩放模式。

图片与容器的宽高比不同时，默认模式 `scaleToFill` 会拉伸图片。需要完整显示二维码时可用 `aspectFit`，允许裁剪头像时可用 `aspectFill`。固定宽度或高度时，可分别使用 `widthFix` 或 `heightFix`。

`recommended` 默认关闭此规则。在 `rules` 中设置 `'wechat/image-mode': 'warn'` 即可启用。若允许显式拉伸，可设置 `'wechat/image-mode': ['warn', { checkScaleToFill: false }]`，仅检查缺失或空白的 `mode`。

规则跳过动态绑定、同名自定义组件以及 `node_modules`、`node-modules` 和 `miniprogram_npm` 目录下的模板。

### WXS 语法

[wechat/wxs-syntax](../rules/wechat/wxs-syntax) 检查独立的 `.wxs` 文件和内联 `<wxs>` 模块，默认等级为 `error`。内联模块的诊断定位到原始 WXML 的行列。通过 `src` 引入的模块在对应脚本文件中检查。

检查范围包括 `let`、`const`、箭头函数、解构、展开语法、模板字符串、类、ES 模块、可选链、正则字面量和 `new`。可改用 `var`、普通函数和 `module.exports`。日期和正则表达式可用 [WXS 内置函数](https://developers.weixin.qq.com/miniprogram/dev/reference/wxs/06datatype.html) `getDate` 和 `getRegExp` 创建。

### Skyline 样式

[wechat/skyline-style](../rules/wechat/skyline-style) 检查 `display: grid`、`position: sticky`、浮动和清除浮动等静态布局声明。[wechat/unsupported-selector](../rules/wechat/unsupported-selector) 检查通配选择器和属性选择器。两条规则默认等级均为 `warn`，详见 [Skyline WXSS 支持表](https://developers.weixin.qq.com/miniprogram/dev/framework/runtime/skyline/wxss.html)。

两条规则仅检查明确使用 Skyline 的 WXSS。`app.wxss` 与主包、分包中已注册的页面使用 `app.json` 的渲染器设置，页面配置优先。跳过未独立指定渲染器的共享样式、WebView 页面、动态值和普通 CSS。组件选择器限制独立生效。
