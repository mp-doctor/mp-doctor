# 真机采样

在仓库根目录运行以下命令，为六个平台生成独立的原生小程序。采样页不引入框架、兼容库或网络服务。

```sh
pnpm probe:build
```

| 平台   | 导入开发者工具的目录               | 逻辑层对象 |
| ------ | ---------------------------------- | ---------- |
| 微信   | `output/runtime-probes/mp-weixin`  | `wx`       |
| 抖音   | `output/runtime-probes/mp-toutiao` | `tt`       |
| 支付宝 | `output/runtime-probes/mp-alipay`  | `my`       |
| QQ     | `output/runtime-probes/mp-qq`      | `qq`       |
| 百度   | `output/runtime-probes/mp-baidu`   | `swan`     |
| 小红书 | `output/runtime-probes/mp-xhs`     | `xhs`      |

## 采集

1. 选择对应目录作为小程序根目录，在平台开发者工具中配置自己的测试 AppID。再次生成会覆盖应用和首页文件。请把样本保存在工程外。
2. 在原生客户端使用真机预览。关闭远程调试和自动注入的 polyfill。抖音项目需要在抖音客户端打开。
3. 核对页面显示的平台、系统和基础库版本，点击 **I am on a physical phone**。状态为 `device` 时点击 **Copy JSON**。剪贴板不可用时，手动复制页面下方的 JSON。
4. 对同一平台、同一基础库版本分别采集 iOS 和 Android 样本。保留各客户端的原始结果。

页面只导出协议版本、平台、环境、系统类型与版本、客户端版本、基础库版本和六项探测结果。设备型号和品牌仅用于本地识别模拟器。真机确认依赖操作人核实，导入前请检查样本来源。

## 探测内容

| API                          | 检查                                      |
| ---------------------------- | ----------------------------------------- |
| `fetch`                      | 检查全局对象是否为函数，不发送请求        |
| `TextEncoder`、`TextDecoder` | 分别校验 `A€` 的 UTF-8 编码和解码         |
| `AbortController`            | 调用 `abort()` 后检查信号状态变化         |
| `URL`                        | 检查相对路径解析和查询参数                |
| `structuredClone`            | 检查嵌套数组的值和引用是否独立            |
| `WeakRef`                    | 在同一任务中检查 `deref()` 返回的对象引用 |
| `AggregateError`             | 检查错误消息和 `errors` 中的首项          |

新版探测页输出 `schema: 2`。导入器保留第一版的六项结果。计算新增项目时，只统计测量过该项目的设备记录。配置浏览器目标后，报告分别列出浏览器支持情况和基础库实测结果。

`pass` 表示通过该项检查，`absent` 表示全局对象缺失，`invalid` 表示类型或行为不符合预期，`error` 表示检查时抛出异常。每项独立运行。

## 导入和验证

支持单条 JSON 对象、JSON 数组、多个文件或用 `-` 从标准输入读取。先用 `probe:report` 预览合并结果，省略文件名时只显示已有数据。

```sh
pnpm probe:report ios.json android.json
pnpm probe:import ios.json android.json
pnpm probe:report
pnpm run test
```

导入器拒绝模拟器、未经确认的环境、缺失的检查项、额外字段和无效版本。整批校验通过后才替换 `packages-platforms/_shared/runtime.json`，重复记录只保留一份。若发现误采样，删除对应记录后重新检查报告并构建。

扫描器通过 `host.globalSamples` 匹配完全相同的基础库版本字符串。双端样本全部为 `pass` 时报告 `supported`，全部为 `absent` 时报告 `unsupported`。缺少一端、结果冲突、异常或无效时，该项保留 `unknown`。样本结论的置信度为 `medium`，最低版本为 `null`，不推算其他版本。已记录的 `host.globalVersions` 优先。导入后运行 `pnpm run build` 或包含构建的 `pnpm run test` 更新本地包。
