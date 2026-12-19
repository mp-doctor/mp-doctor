# Baseline and CI

Review the initial findings and save a baseline. Commit the JSON file. Use the same targets and rules in CI.

```sh
pnpm exec mp-doctor --update-baseline
pnpm exec mp-doctor --baseline mp-doctor.baseline.json --fail-on warn -r console,sarif
```

Fingerprints use the rule ID, feature, source or artifact path and normalized snippet. Duplicate occurrences consume counts individually. SARIF marks existing risks as `unchanged` and new risks as `new`.

If your baseline predates the switch to English diagnostics, a translated feature name can make an existing finding appear new. Review the differences before running `--update-baseline` on the same build.

`failOn` defaults to `error`. Choose `warn` for new warnings and errors or `never` to continue. Informational findings do not affect the baseline. The plugin writes reports before raising a threshold error.

| Exit code | Result                                                       |
| --------- | ------------------------------------------------------------ |
| 0         | Passed                                                       |
| 1         | Reached a scan threshold or exceeded a comparison limit      |
| 2         | Invalid arguments, configuration, paths or report I/O        |
| 3         | Artifact scan or baseline processing failed after validation |

## Multiple platforms

Version 2 stores fingerprint counts under `platforms`, keyed by platform ID. Comparisons count new, existing and resolved findings only for the active platform. Run these commands in sequence to update both platforms in one file.

```sh
pnpm exec mp-doctor --platform mp-weixin --update-baseline
pnpm exec mp-doctor --platform mp-toutiao --update-baseline
pnpm exec mp-doctor --platform mp-toutiao --baseline mp-doctor.baseline.json
```

Version 1 baselines lack a platform ID. They are read as `mp-weixin` and migrated on the next update. Create a separate baseline for other platforms. For parallel CI jobs, use `--baseline 'ci/{platform}.json'` to write separate files.

## GitHub Actions comparison

Copy the [reusable workflow](https://github.com/mp-doctor/mp-doctor/blob/main/.github/workflows/mp-doctor.yml) to `.github/workflows/mp-doctor.yml`. Install `mp-doctor` as a development dependency, pin pnpm in `packageManager` and commit the lockfile. Save the caller below as `.github/workflows/check.yml` and adjust the build script and output directory.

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

On target branch pushes, the workflow saves JSON and SARIF. On a PR, it queries the [workflow runs API](https://docs.github.com/en/rest/actions/workflow-runs) for successful pushes in the same workflow matching the base branch and exact base SHA. It [downloads the matching unexpired artifact](https://github.com/actions/download-artifact) and compares it with the PR merge result. Limit violations return 1 after writing the job summary and `summary.md`.

The default is `--max-new-errors=0`. Supplying `limits` replaces the entire list. Pass one `--option=value` per line, without shell quotes around paths containing spaces. Use distinct `artifact-name` values for separate platforms. A missing base report returns 2 by default. For initial setup, `allow-missing-base: true` records a skipped comparison in the summary. API and download errors still fail the job.

Use the same platform, rules and targets for both scans and disable report filters. Enable `mp/duplicate-asset` on both sides to compare redundant bytes. The workflow collects full file inventories and references. The summary includes source and generated positions for added risks, growth drivers and up to ten optimization candidates. Package moves reduce only the main package. Each estimate applies independently.

## GitLab CI

The [GitLab job artifacts API](https://docs.gitlab.com/api/job_artifacts/) retrieves the same job's report from the latest successful pipeline on the target branch. Run the job on that branch and grant the merge request job access to the artifact through `CI_JOB_TOKEN`. Branch lookup may select a newer commit if the target advances. A failed download stops comparison. The job retains the current reports on failure.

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
