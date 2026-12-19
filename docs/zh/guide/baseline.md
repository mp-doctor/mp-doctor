# 基线与 CI

首次接入时，检查报告并生成基线。未指定文件名时写入 `mp-doctor.baseline.json`。

```sh
pnpm exec mp-doctor dist/build/mp-weixin --update-baseline
```

将基线纳入版本控制，在 CI 中使用相同的目标版本和规则配置。

如果基线生成于诊断文案改用英文之前，特性名称的变化可能使存量问题被标记为新增。请先核对差异，再针对同一份构建产物运行 `--update-baseline`。

```sh
pnpm exec mp-doctor dist/build/mp-weixin --baseline mp-doctor.baseline.json --fail-on warn --report console,sarif
```

SARIF 2.1.0 报告保留全部命中。配置基线后，存量风险标记为 `unchanged`，新增风险标记为 `new`。路径相对项目根目录。存在本地 Source Map 映射时以源码为主位置，产物作为关联位置。

基线按规则、特性、源文件路径或产物路径及归一化片段匹配，重复命中逐次抵扣。仅新增警告和错误参与失败判定。CLI 退出码 `0` 表示检查通过，`1` 表示达到失败阈值，`2` 表示参数、配置、路径或报告读写异常，`3` 表示通过输入校验后扫描产物或处理基线时发生异常。构建插件会在写完报告后抛出阈值错误。

## 多平台基线

第 2 版基线在 `platforms` 下按平台标识保存指纹和次数。每次比较只统计当前平台的新增、存量和已解决问题。依次执行以下命令可在同一文件中更新两个平台的记录。

```sh
pnpm exec mp-doctor --platform mp-weixin --update-baseline
pnpm exec mp-doctor --platform mp-toutiao --update-baseline
pnpm exec mp-doctor --platform mp-toutiao --baseline mp-doctor.baseline.json
```

第 1 版基线没有平台字段，读取时归入 `mp-weixin`，首次更新时迁移到第 2 版。其他平台需要单独生成基线。并行运行的 CI 任务可使用 `--baseline 'ci/{platform}.json'` 将各平台的基线写入独立文件。

## GitHub Actions 报告对比

将[可复用工作流](https://github.com/mp-doctor/mp-doctor/blob/main/.github/workflows/mp-doctor.yml)保存到项目的 `.github/workflows/mp-doctor.yml`。将 `mp-doctor` 加入开发依赖，用 `packageManager` 固定 pnpm 版本，提交锁文件。下面的调用示例另存为 `.github/workflows/check.yml`，按项目修改构建脚本和产物目录。

```yaml
name: Mini Program checks

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  report:
    permissions:
      contents: read
      actions: read
    uses: ./.github/workflows/mp-doctor.yml
    with:
      out-dir: dist/build/mp-weixin
      build-script: build:mp-weixin
      platform: mp-weixin
      artifact-name: mp-doctor-weixin
      limits: |
        --max-new-errors=0
        --max-new-warnings=5
        --max-main-growth=20KiB
        --max-subpackage-growth=5%
        --max-subpackage-growth=shop=100KiB
        --max-file-growth=common/vendor.js=16KiB
        --max-dependency-growth=@demo/ui=2%
```

同一个工作流在目标分支收到推送时保存 JSON 和 SARIF。在 PR 中，工作流用[运行记录 API](https://docs.github.com/en/rest/actions/workflow-runs)匹配目标分支、目标提交 SHA 和成功的推送任务，用[跨任务下载](https://github.com/actions/download-artifact)读取同名且未过期的报告。当前扫描使用 PR 合并结果。对比超限时，任务摘要和 `summary.md` 仍保留结果，任务返回 1。

默认阈值为 `--max-new-errors=0`，传入 `limits` 会替换整组阈值。每行传一个 `--选项=值`，含空格的路径无需额外引号。多个平台分别指定唯一的 `artifact-name`。目标提交缺少报告时默认返回 2。首次接入可设 `allow-missing-base: true`，此时摘要会注明跳过对比。API 或下载失败仍会中止任务。

两次扫描应使用相同的平台、规则和目标版本，关闭报告过滤。两端启用 `mp/duplicate-asset` 后才会显示重复资源变化。工作流已开启文件清单和引用分析，摘要列出新增诊断的源码及产物位置、主要增长来源和最多 10 条优化建议。移入分包仅减少主包体积，各项估算独立计算。

## GitLab CI

下面的任务使用 [GitLab 产物 API](https://docs.gitlab.com/api/job_artifacts/) 获取目标分支最近一次成功流水线中同名任务的报告。目标分支需要运行该任务，并允许合并请求任务使用 `CI_JOB_TOKEN` 读取产物。该接口按分支名选择报告，分支更新后可能与创建合并请求时的提交不同。下载失败会中止对比。任务始终保留本次报告。

```yaml
mp-doctor:
  image: node:24
  rules:
    - if: '$CI_PIPELINE_SOURCE == "merge_request_event"'
    - if: '$CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH'
  script:
    - corepack enable
    - pnpm install --frozen-lockfile
    - pnpm run build:mp-weixin
    - pnpm exec mp-doctor dist/build/mp-weixin -r json,sarif --include-file-sizes --include-references --fail-on never --report-dir ci/current
    - |
      if [ "$CI_PIPELINE_SOURCE" = merge_request_event ]; then
        ref=$(node -p 'encodeURIComponent(process.env.CI_MERGE_REQUEST_TARGET_BRANCH_NAME)')
        project="$CI_MERGE_REQUEST_TARGET_PROJECT_ID"
        curl --fail --location --silent --show-error \
          --output ci/base.json \
          "$CI_API_V4_URL/projects/$project/jobs/artifacts/$ref/raw/ci/current/report.json?job=mp-doctor&job_token=$CI_JOB_TOKEN"
        pnpm exec mp-doctor compare ci/base.json ci/current/report.json \
          --max-new-errors 0 --max-file-growth 32KiB --max-dependency-growth 10% \
          --markdown > ci/current/summary.md
      fi
  artifacts:
    when: always
    paths:
      - ci/current/
```
