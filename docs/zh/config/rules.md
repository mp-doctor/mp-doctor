# 预设与规则

默认预设 `recommended` 包含当前平台的推荐规则。`all` 增加可选规则，`strict` 把所有内置规则设为错误。`compatibility`、`performance`、`quality` 分别选择兼容性、体积和质量检查。`extends: []` 仅启用显式选择的规则。

`recommended` 和 `all` 以 `warn` 启用 `customRules` 并允许自动降级。`strict` 以 `error` 启用这些规则并关闭自动降级。插件规则需要通过预设或规则配置显式启用。

| 专项预设     | 检查范围                                                                                                                                                           |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `production` | 合并 `quality` 和 `performance`，覆盖缺失引用、配置错误、Source Map 和体积预算。                                                                                   |
| `size`       | 在 `performance` 基础上增加 `mp/unused-asset`、`mp/duplicate-script`、`mp/multiple-dependency-versions` 和 `mp/duplicate-dependency`，每次构建重新检查跨文件关系。 |
| `legacy`     | 合并 `compatibility` 与 `parse/error`。用 `targets` 或 `browserslist` 指定最低运行版本。                                                                           |

例如，`extends: ['production', 'legacy']` 同时检查发布产物和旧版环境兼容性。三个预设均保留规则默认级别和自动降级策略。

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  extends: ['recommended', 'performance'],
  rules: {
    'js/no-intl': 'error',
    'js/no-bigint': 'off',
    'wechat/api-version': ['warn', { ignoreGuarded: true }],
    'wechat/package-size': ['error', { maxBytes: 2097152 }],
    'wechat/main-package-size': ['error', { maxBytes: 1800 * 1024 }],
    'wechat/total-package-size': ['error', { maxBytes: 15 * 1024 * 1024 }],
    'mp/duplicate-asset': 'warn',
    'mp/asset-size': ['warn', { maxBytes: 512000 }],
  },
})
```

`defineConfig` 根据所选平台和 `plugins` 推导项目规则与内联预设的参数类型。无参数规则只接受等级。注册插件时保留插件对象的具体类型，编辑器即可提示命名空间下的规则名和允许覆盖的字段。可用 `satisfies ProjectConfig<typeof plugins>` 检查独立配置对象。

预设按声明顺序合并。仅修改等级时保留已有参数，元组参数与规则默认值合并。用户的 `rules` 最后生效。扫描前会检查规则标识和参数。

可选等级为 `off`、`info`、`warn` 和 `error`。规则中的包体积上限优先于 `maxPackageBytes`。单个资源默认限制为 500 KiB，跳过 Source Map。

## 文件级规则与忽略配置

`files` 使用 Node.js 的 POSIX glob 语法，路径相对 `outDir`，以 `/` 分隔。任一模式匹配诊断主位置的产物路径即可生效。Source Map 映射后的源码位置、关联位置和包级统计不参与匹配。

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  exclude: ['fixtures/**'],
  rules: { 'js/no-intl': 'error' },
  overrides: [
    { files: ['**/miniprogram_npm/**'], rules: { 'js/no-intl': 'warn' } },
    { files: ['common/vendor.js'], rules: { 'js/no-intl': 'off' } },
  ],
  ignores: [
    {
      files: ['legacy/**'],
      rules: ['js/no-intl'],
      reason: 'Pending legacy module migration',
      expires: '2027-06-30',
    },
  ],
})
```

1. `exclude` 跳过文件检查和体积统计，引用解析仍可查找这些文件。
2. `overrides` 在预设和全局规则之后生效。同一规则以最后匹配的级别为准。显式级别跳过自动降级，沿用全局参数或规则默认值。可用 `off` 关闭指定文件的诊断，也可仅为匹配的文件启用规则。共享分析仍会访问选中的文件。
3. `ignores` 按顺序匹配文件和规则，第一条匹配且有效的配置移除诊断并计数。可选字段 `reason` 在报告中说明原因。`expires` 指定有效期的最后一天，按 UTC 计算，省略时长期有效。
4. `baseline` 比较或保存剩余风险。基线中已记录、本次被忽略的风险计入已解决。只有剩余的新增风险参与 `failOn` 判定。

终端和 HTML 显示忽略总数。JSON 的 `ignores` 按配置项和规则逐条列出匹配模式、次数、状态以及已填写的原因和到期日。`applied` 表示已移除诊断，`unused` 表示本次移除次数为零，包括被前序配置覆盖的情况。`expired` 表示已过期，诊断继续匹配后续配置。状态本身不触发构建失败。展示筛选保留原始计数。SARIF 的运行属性和修复提示词中的 JSON 也包含这些记录。

## 体积预算与重复资源

`wechat/package-size` 分别检查主包和每个分包，规则中的 `maxBytes` 优先于全局 `maxPackageBytes`。`wechat/main-package-size` 仅检查主包，`wechat/total-package-size` 检查所有包的合计体积。后两条规则各自使用显式设置的 `maxBytes`。只有超过上限才会报告。示例中的数值为项目预算，实际项目可自行设置。

通过 `performance`、`all`、`strict` 或显式规则配置启用 `mp/duplicate-asset`。扫描器按字节数筛选资源，再对大小相同的文件计算原始内容的 SHA-256 摘要。跳过空文件和 Source Map。每组保留路径排序最靠前的文件作为参照，在其余副本的第一行报告。跨包复用前需核对分包引用限制。

`performance`、`all` 和 `strict` 包含四条可选检查。`mp/large-script` 和 `mp/large-style` 分别按原始文件大小检查脚本和样式，默认上限为 500 KiB 和 100 KiB。`mp/large-inline-asset` 在文本产物中按每个 Base64 数据 URL 的编码长度检查，计入填充字符，跳过前缀，默认上限为 10 KiB。三条规则均可通过 `maxBytes` 调整上限。`mp/source-map-in-package` 报告扫描范围内的 `.map` 文件。

## 依赖检查

以下规则默认关闭。可在 `rules` 中将所需规则设为 `warn`，也可通过 `all` 或 `strict` 启用。扫描器会重新访问文件以汇总跨文件信息，无需开启 `reportOptions.includeReferences`。

- `mp/multiple-dependency-versions` 按安装根目录的 `package.json` 比较非空版本，优先使用清单中的名称，缺失时从最内层安装路径读取。支持 pnpm 虚拟存储、Yarn 解包目录和 cnpm 编码目录中的作用域包。每个版本保留一个路径。
- `mp/duplicate-script` 忽略 BOM、末尾独占一行的 Source Map 注释、空白文件和空的 `Page({})`、`App({})`、`Component({})` 注册脚本。可用 `['warn', { minBytes: 256, ignoreRuntime: true }]` 跳过小于 256 字节的脚本、`runtime.js` 及带十六进制哈希值的运行时文件。默认值分别为 `0` 和 `false`。
- `mp/unused-page` 从启动页、标签栏和应用入口追踪静态跳转、分享路径及动态跳转的固定前缀。可用 `['warn', { entries: 'campaign/index,shop/detail' }]` 补充外部入口，多个页面以逗号分隔，分包页面需包含分包根目录。推测的路径不写入依赖图。
- `mp/unused-style` 识别模板中的条件类名、脚本拼接前缀以及 `externalClasses` 声明的属性。显式设置 `component: true`、`styleIsolation: "isolated"` 且模板未引入其他模板时，按组件检查同名样式表。其余样式表共享项目内的类名。无固定前缀的动态绑定会跳过对应范围的检查。
- `mp/unused-asset` 从应用、注册页面和组件追踪媒体及字体。除静态引用外，还会保留匹配模板插值、脚本拼接前缀或动态目录后固定文件名的资源。缺少可解析的页面入口时检查所有选中的文本文件。删除前请核对运行时生成的路径。
- `wechat/unused-component` 检查微信全局和局部组件声明，详见[微信平台](../platforms/wechat)。
- `mp/circular-dependency` 沿脚本、样式、模板和组件声明查找循环，在首个引用处报告并列出其余位置。页面跳转和资源引用不参与检查。
- `mp/duplicate-dependency` 比较不同主包或分包中 `miniprogram_npm` 和 `node_modules` 下的同名依赖。按相对路径和文件内容分组，计入保留的 `package.json` 及版本，跳过 Source Map。每组列出各包的一处位置。

### 脚本与包分析

- `mp/unused-script` 检查没有其他文件静态引用的脚本。应用、自定义标签栏、已注册页面和组件脚本作为入口。使用 `entries: 'worker.js,bootstrap.js'` 补充入口，设置 `includeDependencies: true` 可检查 npm 脚本。
- `mp/deep-dependency` 计算从任一入口经过静态 import 或 require 到达目标的最短路径。`maxDepth` 默认允许 10 层，在首个超限引用处报告并关联此前路径。支持通过 `entries` 补充入口。
- `mp/large-dependency` 按安装目录独立汇总字节数，嵌套安装单独计量，跳过 Source Map。`maxBytes` 默认为 512000。
- `mp/main-package-dependency` 在主包依赖仅被一个分包直接引用时提出移动建议。使用 `minBytes` 排除小依赖，移动前请检查动态导入。
- `mp/duplicate-style` 和 `mp/duplicate-template` 忽略 BOM 和纯空白文件，按完整文本比较，每份副本关联首次出现的位置。两条规则的 `minBytes` 均默认为 0。
- `mp/invalid-source-map` 检查末尾 `sourceMappingURL` 指向的本地文件，以及所选普通第 3 版映射文件的结构。跳过内联和远程地址。设置 `checkOrphans: false` 可允许缺少同名产物且无显式引用的映射文件。`parse/error` 已报告的本地映射文件解析错误只显示一次。`mp/source-map-in-package` 单独检查包内是否包含映射文件。

## 微信页面检查

推荐预设将以下问题标为错误，并定位到对应的配置声明或跳转地址。

| 规则                          | 检查内容                                                                              |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `wechat/duplicate-page`       | 主包和分包中重复注册同一页面。                                                        |
| `wechat/invalid-entry-page`   | `entryPagePath` 指向未注册的页面。                                                    |
| `wechat/invalid-tabbar`       | tabBar 页面未注册或本地图标缺失。                                                     |
| `wechat/invalid-preload-rule` | 预下载的触发页面或目标包不存在。目标包可填写分包根目录、分包名或主包标识 `__APP__`。  |
| `wechat/unregistered-page`    | 静态跳转地址指向未注册的页面。                                                        |
| `wechat/invalid-tabbar-route` | 使用 `navigateTo` 或 `redirectTo` 打开 tabBar 页面，或使用 `switchTab` 打开普通页面。 |

扫描器检查对 `wx.navigateTo`、`wx.redirectTo`、`wx.switchTab`、`wx.reLaunch` 的直接调用和 WXML 中对应的 `navigator` 跳转。匹配页面时忽略查询参数和片段标识符。仅在已注册的页面文件中解析相对路径，跳过动态地址、插件地址和跨小程序跳转。

## 自动降低诊断等级

推荐预设、分类预设和 `all` 会把已有保护措施或目标环境已支持的特性降为 `info`。严格预设保留配置的等级。使用预设名称或直接传入预设对象，结果一致。

自定义预设和项目配置中的 `autoDowngrade` 默认为 `false`。设为 `true` 时，对同一对象的 `rules` 中所有规则启用自动降级。也可以指定规则列表，例如 `autoDowngrade: ['wechat/api-version']`。列表中的规则必须出现在同一对象的 `rules` 中。最后一次配置规则时，等级和降级策略一起生效。

`mp-doctor print-config` 输出合并后的 `rules` 和 `autoDowngrade` 列表，并设置 `extends: []`，避免重新加载时启用默认预设。JSON 无法保存函数，复用配置时需要另行传入原有的 `platforms`、`plugins` 和 `customRules`。

参阅[规则索引](../rules/)或[开发规则](../developer/create-rule)。

使用 `wechat/recommended` 或 `wechat/strict` 可单独选择微信平台检查。选择 `mp-toutiao` 时，使用 `douyin/recommended` 或 `douyin/strict` 单独启用[抖音平台检查](../platforms/douyin)。选择 `mp-alipay` 时，使用 `alipay/recommended` 或 `alipay/strict` 单独启用[支付宝平台检查](../platforms/alipay)。[QQ](../platforms/qq) 和[百度](../platforms/baidu)分别提供 `qq/recommended`、`qq/strict` 和 `baidu/recommended`、`baidu/strict`。[小红书](../platforms/xhs)提供 `xhs/recommended` 和 `xhs/strict`。
