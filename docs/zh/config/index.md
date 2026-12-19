# 配置

CLI 依次查找当前目录下的 `mp-doctor.config.ts`、`.js`、`.mjs`、`.mts`、`.cjs` 和 `.json` 文件。可用 `--config` 指定配置路径。命令行参数覆盖对应字段。查看 `mp-doctor --help` 或 [MpDoctorOptions](https://github.com/mp-doctor/mp-doctor/blob/main/packages-engine/types/src/config.ts) 获取完整定义。

使用 `init --json --platform mp-qq` 生成 `mp-doctor.config.json` 和本地 `mp-doctor.schema.json`。编辑器按所选平台提示目标版本字段、预设、规则和选项。切换平台或升级后，运行 `mp-doctor schema --platform mp-qq > mp-doctor.schema.json` 更新提示，并同步修改配置中的 `platform`。需要插件、自定义函数或附加适配器时，使用 TypeScript 配置。

| 选项                    | 说明                                                                                                                                                                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`                  | 路径基准，默认取构建工具提供的根目录或当前工作目录                                                                                                                                                                                                 |
| `platform`、`platforms` | 选择平台和注册[附加适配器](../developer/platform)，内置 `mp-weixin`（默认）、[`mp-toutiao`](../platforms/douyin)、[`mp-alipay`](../platforms/alipay)、[`mp-qq`](../platforms/qq)、[`mp-baidu`](../platforms/baidu) 和 [`mp-xhs`](../platforms/xhs) |
| `outDir`                | 构建产物目录，对应 CLI 位置参数                                                                                                                                                                                                                    |
| `exclude`               | 相对产物目录的 glob 数组，跳过诊断及体积统计，保留引用解析                                                                                                                                                                                         |
| `overrides`, `ignores`  | [按产物路径调整规则级别和忽略诊断](./rules#文件级规则与忽略配置)。                                                                                                                                                                                 |
| `targets`               | 浏览器版本对应 `--ios`、`--chrome`，基础库版本根据平台选择 `--wechat`、`--douyin` 或 `--alipay`                                                                                                                                                    |
| `browserslist`          | 查询字符串或数组，对应 `--browserslist`，显式 `targets` 按字段覆盖查询结果                                                                                                                                                                         |
| `extends`、`plugins`    | 选择预设和注册规则插件                                                                                                                                                                                                                             |
| `reportOptions`         | [报告筛选选项](../guide/reports)                                                                                                                                                                                                                   |
| `customRules`           | 项目自定义的同步规则数组                                                                                                                                                                                                                           |
| `rules`                 | 参阅[预设和规则参数](./rules)，按规则 ID 指定 `off`、`info`、`warn` 或 `error`                                                                                                                                                                     |
| `maxPackageBytes`       | 主包和每个分包的独立上限，按扫描文件的磁盘字节数计算，默认只统计                                                                                                                                                                                   |
| `reports`               | 默认 `['console']`，CLI 支持重复 `--report` 或用逗号分隔                                                                                                                                                                                           |
| `reportDir`             | 对应 `--report-dir`，默认 `reports/mp-doctor`                                                                                                                                                                                                      |
| `failOn`                | 对应 `--fail-on`，默认 `error`，可设为 `warn` 或 `never`                                                                                                                                                                                           |
| `baseline`              | 对应 `--baseline`，读取指定 JSON 中的存量风险                                                                                                                                                                                                      |
| `updateBaseline`        | 对应 `--update-baseline`，将本次风险写入基线，默认关闭                                                                                                                                                                                             |

### Browserslist

```sh
pnpm exec mp-doctor dist/build/mp-weixin --browserslist 'ios_saf >= 15, Chrome >= 80' --wechat 2.30.0
```

仅提取 `ios_saf`、`chrome` 和 `and_chr` 的最低版本，版本区间取下界。查询结果完全不含这些浏览器时报告配置错误。

### 自定义规则

```ts
import { defineConfig } from 'mp-doctor'

export default defineConfig({
  customRules: [
    {
      id: 'custom/debug-marker',
      feature: '调试标记',
      suggestion: '移除生产产物中的调试标记。',
      check({ file, code }) {
        if (!file.endsWith('.js')) {
          return []
        }

        return Array.from(code.matchAll(/__DEBUG__/g), match => ({
          offset: match.index,
        }))
      },
    },
  ],
  rules: { 'custom/debug-marker': 'error' },
})
```

`check` 同步接收 `file`、`code`、`package` 和 `targets`，逐个检查选中的 JS、WXS、CSS、WXSS、WXML 和 JSON 文件。每次命中提供从零开始的 UTF-16 偏移量 `offset`，可附加 `feature`、`guarded` 和 `confidence`。诊断统一参与 Source Map 定位、等级覆盖、基线对比和 CI 判定。规则 ID 以 `custom/` 开头。重复注册、未知规则、回调异常和无效结果按配置错误处理。
