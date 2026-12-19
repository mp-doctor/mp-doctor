import { existsSync, unlinkSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { resolveConfig } from '@mp-doctor/core'
import type { PlatformRegistry } from '@mp-doctor/types'
import type { cac } from 'cac'
import * as v from 'valibot'
import { configFiles } from '../config'
import { configSchema } from '../schema'

/**
 * Keep generated JSON and its platform schema together without replacing existing files.
 * @param options - Serializable starter settings.
 * @param schema - Editor hints for the selected platform.
 */
function writeJson(options: object, schema: ReturnType<typeof configSchema>) {
  const name = 'mp-doctor.schema.json'
  const config = { $schema: `./${name}`, ...options }

  writeFileSync(name, `${JSON.stringify(schema, null, 2)}\n`, { flag: 'wx' })

  try {
    writeFileSync(
      'mp-doctor.config.json',
      `${JSON.stringify(config, null, 2)}\n`,
      { flag: 'wx' },
    )
  } catch (error) {
    unlinkSync(name)

    throw error
  }
}

/**
 * Create a typed starter config or a JSON config with a local editor schema.
 * @param cli - Command registry for this invocation.
 * @param platforms - Adapters registered by the executable.
 */
export function registerInit(
  cli: ReturnType<typeof cac>,
  platforms: PlatformRegistry,
) {
  cli
    .command('init', 'Create a TypeScript or JSON configuration')
    .option('--platform <platform>', 'Target platform')
    .option('--out-dir <dir>', 'Build directory')
    .option('--json', 'Create a JSON config with a local schema')
    .action((raw: unknown) => {
      const { json, ...options } = v.parse(
        v.object({
          platform: v.exactOptional(v.string()),
          outDir: v.exactOptional(v.string()),
          json: v.optional(v.boolean(), false),
        }),
        raw,
      )
      const resolved = resolveConfig(platforms, options)
      const existing = configFiles.find(file => existsSync(file))

      if (existing !== undefined) {
        throw new Error(`Configuration already exists: ${existing}`)
      }

      const config = {
        platform: resolved.adapter.name,
        ...options,
        extends: ['recommended'],
      }

      if (json) {
        writeJson(config, configSchema(resolved))

        return
      }

      const source = JSON.stringify(config, null, 2)

      writeFileSync(
        'mp-doctor.config.ts',
        `import { defineConfig } from 'mp-doctor'\n\nexport default defineConfig(${source})\n`,
        { flag: 'wx' },
      )
    })

  cli
    .command('schema', 'Print the JSON configuration schema')
    .option('--platform <platform>', 'Target platform')
    .action((raw: unknown) => {
      const options = v.parse(
        v.object({ platform: v.exactOptional(v.string()) }),
        raw,
      )
      const schema = configSchema(resolveConfig(platforms, options))

      process.stdout.write(`${JSON.stringify(schema, null, 2)}\n`)
    })
}
