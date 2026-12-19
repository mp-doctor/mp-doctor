# Device sampling

Run this command at the repository root to generate six native Mini Programs. The probe page uses no framework, polyfills or network service.

```sh
pnpm probe:build
```

| Platform    | Project root to import             | Logic layer global |
| ----------- | ---------------------------------- | ------------------ |
| WeChat      | `output/runtime-probes/mp-weixin`  | `wx`               |
| Douyin      | `output/runtime-probes/mp-toutiao` | `tt`               |
| Alipay      | `output/runtime-probes/mp-alipay`  | `my`               |
| QQ          | `output/runtime-probes/mp-qq`      | `qq`               |
| Baidu       | `output/runtime-probes/mp-baidu`   | `swan`             |
| Xiaohongshu | `output/runtime-probes/mp-xhs`     | `xhs`              |

## Collect samples

1. Import the platform directory as the Mini Program root in its developer tools. Configure your own test AppID. Regeneration replaces app and page files. Store samples outside the project.
2. Open a device preview in the native client. Disable remote debugging and automatic polyfills. Open the Douyin project in Douyin.
3. Check the platform, OS and base library version on the page. Tap **I am on a physical phone**. When the status reads `device`, tap **Copy JSON**. If clipboard access fails, select the JSON below the buttons.
4. Repeat on iOS and Android for the same platform and library version. Keep the original results from each client.

The export contains only the protocol version, platform, environment, OS and OS version, client version, base library version and six outcomes. Device brand and model are used locally to detect simulators. Physical device confirmation relies on the operator. Review the origin of samples before importing.

## Probe coverage

| API                          | Check                                                      |
| ---------------------------- | ---------------------------------------------------------- |
| `fetch`                      | Check for a function without making a request              |
| `TextEncoder`, `TextDecoder` | Independently encode and decode the UTF-8 bytes of `A€`    |
| `AbortController`            | Verify the signal changes after `abort()`                  |
| `URL`                        | Resolve a relative path and preserve its query             |
| `structuredClone`            | Verify nested array contents and separate references       |
| `WeakRef`                    | Verify object identity after dereferencing in the same job |
| `AggregateError`             | Verify the message and first item in `errors`              |

The page emits `schema: 2`. The importer retains the six original checks from version 1. Only devices that measured a new feature count toward its consensus. Reports list sampled host results alongside configured browser targets.

Each probe runs independently. Outcomes are `pass` for the tested behavior, `absent` for a missing global, `invalid` for an unexpected type or result, and `error` for a thrown exception.

## Import and verify

Supply a JSON object, an array, multiple files or `-` for stdin. Preview the merged observations with `probe:report`. Without input files it shows only stored records.

```sh
pnpm probe:report ios.json android.json
pnpm probe:import ios.json android.json
pnpm probe:report
pnpm run test
```

The importer rejects simulators, unconfirmed environments, missing probes, extra fields and invalid versions. It validates the entire batch before replacing `packages-platforms/_shared/runtime.json` and removes exact duplicates. To correct an erroneous measurement, remove that record, review the report and rebuild.

The scanner looks up `host.globalSamples` by exact base library version string. It reports `supported` for unanimous `pass` and `unsupported` for unanimous `absent` across both mobile systems. Missing systems, conflicts, exceptions and invalid results leave the individual API `unknown`. Observed results use `medium` confidence and a `null` minimum version. Other versions are unaffected. Published `host.globalVersions` entries take precedence. Run `pnpm run build` or the build included in `pnpm run test` after importing.
