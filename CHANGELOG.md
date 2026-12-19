# Changelog

## Unreleased

### Added

- Scan compiled WeChat, Douyin, Alipay, QQ, Baidu and Xiaohongshu projects through the CLI, Node.js API and seven bundler plugins, including Bun.
- Configure per-file rule severity and temporary exceptions. Trace diagnostics through source maps and inspect package ownership, duplicate dependencies and size recommendations.
- Compare saved reports against CI limits and generate local HTML trends across builds. Include build labels, file sizes and static references on demand.
- Inspect incremental scan timings, cache reuse and invalidation reasons. Define custom rules, presets and platform adapters with the public SDK.

### Compatibility

- Use matching versions of all MP Doctor packages and Node.js `^22.22.2 || ^24.15.0 || >=26.0.0`.
- Scan reports use schema version 1. Legacy unversioned reports remain readable. Trend analysis now checks each report's version before reading its timeline label.
- Refresh the platform configuration schema after upgrading. Review the [migration guide](https://mp-doctor.ntnyq.dev/api/migration) before replacing deprecated types.
