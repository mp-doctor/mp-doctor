# 首次发布检查清单

1. 核对 [16 个包](../api/migration) 的 npm 包名、所有权、公开访问权限和可用版本号。为每个包配置 npm Trusted Publishing，仓库填写 `mp-doctor/mp-doctor`，工作流填写 `release.yml`。
2. 在干净的 `main` 工作区使用根目录清单指定的 Node.js 和 pnpm 版本，执行 `pnpm install --frozen-lockfile`、`pnpm run release:check` 和 `pnpm run test:browser`。需要安装 Chromium 时执行 `pnpm --filter @mp-doctor/reporter exec playwright install --only-shell chromium`。
3. 确认源码和构建声明类型检查、测试与文档构建通过。最后的 `pack:check` 检查压缩包内容，并在临时项目安装本地压缩包，加载全部公开入口，验证命令行、Node.js API、自定义规则和 esbuild 构建。外部依赖需已缓存或可下载。
4. 复核双语文档、[类型迁移表](../api/migration)、[报告兼容策略](../guide/reports#schema) 和英文发布说明。根目录与所有公开包使用同一版本号。推送前核对版本变更和标签。推送 `v*` 标签会触发发布。
5. 检查发布工作流、各包已发布版本和来源证明。在新项目中安装已发布版本，验证命令行和 JSON 输出。

## 候选版本验证

- 检查 Linux、Windows 和 macOS 上 Node.js 22、24、26 的 CI 结果。对照迁移表审查 `packages/mp-doctor/tests/exports.json` 的变化。npm 和 pnpm 在各自的临时项目中安装打包文件。
- 执行 `npm whoami` 和 `npm trust list mp-doctor`。根据各包清单逐一检查作用域包。参照 [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) 核对 GitHub 所有者、仓库、工作流文件名和发布权限。打标签前处理缺失的包或权限。
- 本地演练时，使用尚未发布的版本号，对每份候选压缩包执行 `npm publish <archive.tgz> --dry-run --access public --tag next --ignore-scripts`。本地演练检查包元数据，托管发布任务验证 OIDC 身份。
- 工作流要求标签匹配根版本，拒绝 `v0.0.0`。预发布版本使用 `next`，正式版本使用 `latest`。仅发布任务获得 OIDC 权限。任务直接发布已验证的压缩包，最后发布 `mp-doctor`。若中途失败，重试前逐一检查各包在 npm 上的版本。
