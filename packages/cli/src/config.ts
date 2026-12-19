import { existsSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import process from 'node:process'
import type { MpDoctorOptions } from '@mp-doctor/types'
import { loadConfig } from 'unconfig'
import * as v from 'valibot'
import { dictionary } from '../../../internal/validation'
import { cliOptions } from './arguments'

/**
 * Shared discovery order for initialization and configuration loading.
 */
const scriptExtensions = ['ts', 'js', 'mjs', 'mts', 'cjs']

/**
 * JSON is discovered after executable configurations.
 */
export const configFiles = [...scriptExtensions, 'json'].map(
  ext => `mp-doctor.config.${ext}`,
)

/**
 * Load the first matching config in the current directory. Use an explicit filename as given.
 * @param path - Config file specified on the command line.
 * @returns The default export of the config file, or an empty object if no default config exists.
 */
async function readConfig(path?: string): Promise<MpDoctorOptions> {
  const selected = path ?? configFiles.find(file => existsSync(file))

  if (selected?.endsWith('.json') === true) {
    const data: unknown = JSON.parse(
      readFileSync(selected, 'utf8').replace(/^\uFEFF/, ''),
    )

    if (
      !v.is(
        v.pipe(
          dictionary,
          v.looseObject({ $schema: v.exactOptional(v.string()) }),
        ),
        data,
      )
    ) {
      throw new Error('Expected a JSON configuration object')
    }

    // Only the editor consumes the schema URL. Core validates every remaining field.
    const { $schema: _schema, ...options } = data

    return {
      ...options,
    }
  }

  const { config, sources } = await loadConfig<MpDoctorOptions>({
    stopAt: dirname(process.cwd()),
    sources: {
      files: path ?? 'mp-doctor.config',
      extensions: path === undefined ? scriptExtensions : [],
      parser: 'import',
    },
    defaults: {},
  })

  if (path !== undefined && !sources.length) {
    throw new Error(`Config file not found: ${path}`)
  }

  if (!v.is(dictionary, config)) {
    throw new Error('Expected a configuration object')
  }

  return config
}

/**
 * Scans, queries, and prompts share the same merge order. Only explicit CLI options override the config.
 * @param raw - Arguments for the current command.
 * @param outDir - Build directory passed to the scan command.
 * @returns Options including platforms registered in the config file and the resolved platform ID.
 */
export async function readOptions(
  raw: unknown,
  outDir?: string,
): Promise<MpDoctorOptions> {
  const {
    config,
    report,
    includeFileSizes,
    includeReferences,
    newOnly,
    target,
    ios,
    chrome,
    wechat,
    douyin,
    alipay,
    qq,
    baidu,
    xhs,
    ...overrides
  } = v.parse(cliOptions, raw)
  const options = await readConfig(config)

  const filter = reportOverrides(
    options.reportOptions,
    includeFileSizes,
    includeReferences,
    newOnly,
  )

  const targets = namedTargets(target)

  for (const [key, version] of Object.entries({
    ios,
    chrome,
    wechatBaseLibrary: wechat,
    douyinBaseLibrary: douyin,
    alipayBaseLibrary: alipay,
    qqBaseLibrary: qq,
    baiduBaseLibrary: baidu,
    xhsBaseLibrary: xhs,
  })) {
    if (version !== undefined) {
      targets[key] = version
    }
  }

  return {
    ...options,
    ...overrides,
    ...filter,
    ...(outDir !== undefined ? { outDir } : {}),
    ...(report !== undefined ? { reports: report } : {}),
    ...(Object.keys(targets).length
      ? { targets: { ...options.targets, ...targets } }
      : {}),
  }
}

/**
 * Merge explicit visibility flags with any filters from the config file.
 * @param current - Project report settings.
 * @param includeFileSizes - Optional per-file byte counts.
 * @param includeReferences - Optional graph export flag.
 * @param newOnly - Hide risks matched by the baseline.
 * @returns Report overrides only when requested.
 */
function reportOverrides(
  current: MpDoctorOptions['reportOptions'],
  includeFileSizes?: boolean,
  includeReferences?: boolean,
  newOnly?: boolean,
) {
  if (
    includeFileSizes === undefined &&
    includeReferences === undefined &&
    newOnly !== true
  ) {
    return {}
  }

  return {
    reportOptions: {
      ...current,
      ...(includeFileSizes !== undefined && { includeFileSizes }),
      ...(includeReferences !== undefined && { includeReferences }),
      ...(newOnly === true && { includeExisting: false }),
    },
  }
}

/**
 * Preserve version strings and take the last occurrence of each named target.
 * @param values - Validated key and version pairs.
 * @returns Target overrides applied before dedicated flags.
 */
function namedTargets(values: string[] = []) {
  return Object.fromEntries(
    values.map(value => {
      const separator = value.indexOf('=')

      return [value.slice(0, separator), value.slice(separator + 1)] as const
    }),
  )
}
