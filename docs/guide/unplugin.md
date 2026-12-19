# Bundler plugins

Place the plugin after the mini program compiler and other plugins that write artifacts. Import the options explicitly. The CLI discovers configuration files automatically.

```ts
import MpDoctor from 'mp-doctor/vite'
import { defineConfig } from 'vite'
import options from './mp-doctor.config'

export default defineConfig({
  plugins: [MpDoctor(options)],
})
```

The same default export is available at `mp-doctor/rollup`, `mp-doctor/rolldown`, `mp-doctor/webpack`, `mp-doctor/rspack`, `mp-doctor/esbuild` and `mp-doctor/bun`. The standalone package uses the same suffixes, for example `@mp-doctor/unplugin/vite`.

Vite runs the plugin only on builds. The plugin uses the bundler output directory unless you specify `outDir`. It reads files after emission and skips in-memory esbuild builds. If a later script copies files, run the CLI after that script.

## Bun

With Bun 1.2.22 or later, set `outdir` in `Bun.build`. The plugin scans that directory only after a successful build writes files to disk.

```ts
import MpDoctor from 'mp-doctor/bun'

await Bun.build({
  entrypoints: ['./src/app.ts'],
  outdir: './dist',
  plugins: [MpDoctor({ reports: ['json'] })],
})
```

## Repeated builds

Each plugin instance keeps the last scan in memory. With a built-in adapter, rebuilds reuse diagnostics for unchanged scripts, stylesheets and templates. The plugin checks file metadata and compares text digests when a bundler rewrites files. Changes to manifests, source maps and referenced paths also invalidate affected results.

Every build refreshes the file list, package sizes, baseline comparison, reports and failure status. Changing the output directory, targets, exclusions or rule settings starts a new scan. Registering `plugins` or enabling a `customRules` callback, including through a file override, disables diagnostic reuse. Disabled custom rules alone allow reuse. Unchanged JSON files of up to 512 UTF-16 code units can reuse text within a 1 MiB payload budget per snapshot. Platform checks still run. The CLI and standalone `analyze()` calls keep no cache across scans.

## Build modes and scan callbacks

Set `development` and `production` on the bundler plugin to override shared scan settings. The plugin takes the first defined value from explicit `mode`, the Vite or Webpack/Rspack mode and `NODE_ENV`. Only `development` selects the development profile. All other cases use production. Set `mode` explicitly for custom modes or watch builds. Profiles merge `rules` and `targets` by key and replace other options wholesale. Select the `production` preset separately with `extends`.

```ts
import MpDoctor from 'mp-doctor/vite'

export default MpDoctor({
  development: { extends: ['recommended'], failOn: 'never' },
  production: { extends: ['production'], failOn: 'error' },
  quietRebuilds: true,
  onScan({ stats, comparison }) {
    console.log(
      stats.durationMs,
      stats.cacheHitRate,
      stats.cacheMisses,
      stats.timings,
    )
    if (comparison) {
      console.log(comparison.added.length, comparison.resolved.length)
    }
  },
})
```

The plugin writes reports, awaits `onScan`, then enforces the failure threshold. A thrown error or rejected promise fails the build. Set `quietRebuilds: true` to suppress identical consecutive console reports for the same build. This defaults to false. Report files, callbacks and failure checks still run every time.

The callback receives a `BuildScanResult` with `mode`, absolute `outDir`, the unfiltered `report` and these measurements.

- `stats.durationMs` measures milliseconds from option resolution through scanning and baseline processing. It excludes report output and callback time.
- `stats.cacheHits` counts files with restored diagnostics, `analyzedFiles` counts fresh visits and `skippedFiles` counts files measured only for size. They sum to `report.files`. A cross-file rule that revisits an asset counts as a fresh visit even when it reuses the digest.
- `stats.cacheHitRate` is the fraction of restored visits among restored and analyzed files. It excludes size-only files and returns zero when there are no visits.
- `stats.cacheMisses` counts one reason per analyzed file. Reasons include `cold`, `configuration`, `newFile`, `content`, `sourceMap` for adjacent maps and `dependency` for other input changes. Platform restrictions, extensions, project-wide checks and previously uncacheable files use `adapter`, `extension`, `projectRule` and `uncacheable`.
- `stats.timings` records milliseconds for path discovery (`traversal`), reads (`read`), parsing (`parse`), rule execution (`rules`), link resolution and graph aggregation (`dependencies`), and report generation and writing (`report`). Nested work counts only toward the innermost phase. Total scan time also includes configuration, cache management and baseline processing. Report output is timed separately.
- `comparison` uses `compareReports()` to compare warnings and errors between consecutive scans. It includes `added`, `resolved`, severity changes in `changed`, an `unchanged` count and size differences. The first scan and switches of output directory, platform or mode omit this field. A scan that reaches the failure threshold still participates in the next comparison. The saved baseline continues to govern `report.summary.new` and failure checks.

## TypeScript declarations

You can use entry points such as `mp-doctor/webpack` with `skipLibCheck` disabled without installing the other bundlers.

If you import types directly from `webpack@5.114.1`, TypeScript 7.1 with the `ESNext` library may report `TS2430` on `SerializedMap` and `SerializedSet` ([webpack#24246](https://github.com/webpack/webpack/issues/24246)). MP Doctor uses `skipLibCheck: true` for development. To check published declarations and bundler compatibility, it uses a separate TypeScript configuration with `skipLibCheck: false` and `lib: ["DOM", "ES2023"]`. This limits the standard library types available during that check.
