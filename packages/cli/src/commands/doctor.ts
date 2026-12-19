import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { resolveConfig } from '@mp-doctor/core'
import type { PlatformRegistry, ResolvedConfig } from '@mp-doctor/types'
import type { cac } from 'cac'
import { readOptions } from '../config'

/**
 * Inspect only the directory and application manifest, without executing a scan.
 * @param dir - Absolute resolved build path.
 * @returns A failure message or an empty string on success.
 */
function checkBuild(dir: string) {
  try {
    if (!readdirSync(dir).length) {
      return 'Empty build directory'
    }

    const manifest: unknown = JSON.parse(
      readFileSync(join(dir, 'app.json'), 'utf8').replace(/^\uFEFF/, ''),
    )

    if (
      manifest === null ||
      typeof manifest !== 'object' ||
      Array.isArray(manifest)
    ) {
      return 'Expected an object in app.json'
    }

    return ''
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

/**
 * Count each rule scheduled for execution once, including file-specific opt-ins.
 * @param config - Expanded global settings and ordered file overrides.
 * @returns Number of distinct enabled rules.
 */
function activeRules(config: ResolvedConfig['config']) {
  const ids = new Set<string>()

  for (const rules of [
    config.rules,
    ...(config.overrides ?? []).map(entry => entry.rules),
  ]) {
    for (const [id, setting] of Object.entries(rules)) {
      if ((Array.isArray(setting) ? setting[0] : setting) !== 'off') {
        ids.add(id)
      }
    }
  }

  return ids.size
}

/**
 * Verify adapter registration and the declared host version table when applicable.
 * @param resolved - Validated project settings and rule registry.
 * @returns Structured checks for build and platform data.
 */
function checks({ config, adapter, ruleMetadata }: ResolvedConfig) {
  const { host } = adapter
  const versions = Object.values(host?.versions ?? {})
  const problem = checkBuild(config.outDir)
  const valid =
    !host ||
    (Object.hasOwn(ruleMetadata, host.rule) &&
      versions.length > 0 &&
      versions.every(version => /^\d+(?:\.\d+)*$/.test(version)))

  return [
    {
      name: 'config',
      ok: true,
      detail: `${config.platform} · ${activeRules(config)} active rules`,
    },
    {
      name: 'build',
      ok: !problem,
      detail: problem ? `${config.outDir} · ${problem}` : config.outDir,
    },
    {
      name: 'platform',
      ok: valid,
      detail: host
        ? `${host.global} · ${versions.length} API versions${valid ? '' : ' · Check host rule and version data'}`
        : 'No host table declared',
    },
  ]
}

/**
 * Distinguish invalid configuration from an incomplete build or missing platform data.
 * @param cli - Command registry.
 * @param platforms - Available adapters.
 */
export function registerDoctor(
  cli: ReturnType<typeof cac>,
  platforms: PlatformRegistry,
) {
  cli
    .command(
      'doctor [outDir]',
      'Check configuration, build directory and platform data',
    )
    .option('-c, --config <path>', 'Path to the config file')
    .option('--platform <platform>', 'Target platform')
    .option('--json', 'Print structured checks')
    .action(async (dir: string | undefined, raw: { json?: boolean }) => {
      let results

      try {
        results = checks(resolveConfig(platforms, await readOptions(raw, dir)))

        if (results.some(item => !item.ok)) {
          process.exitCode = 1
        }
      } catch (error) {
        results = [
          {
            name: 'config',
            ok: false,
            detail: error instanceof Error ? error.message : String(error),
          },
        ]
        process.exitCode = 2
      }

      const output =
        raw.json === true
          ? JSON.stringify({ checks: results }, null, 2)
          : results
              .map(
                item =>
                  `${item.ok ? 'PASS' : 'FAIL'}  ${item.name}  ${item.detail}`,
              )
              .join('\n')

      process.stdout.write(`${output}\n`)
    })
}
