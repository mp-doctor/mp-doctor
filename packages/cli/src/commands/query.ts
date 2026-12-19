import process from 'node:process'
import { resolveConfig, resolvePlatform } from '@mp-doctor/core'
import type { PlatformRegistry } from '@mp-doctor/types'
import type { cac } from 'cac'
import { readOptions } from '../config'

/**
 * Load the config and query the registry without accessing the build directory.
 * @param platforms - Platforms supplied by the entry point.
 * @param command - Query target.
 * @param raw - Command-line options.
 * @param id - Optional rule ID.
 */
async function query(
  platforms: PlatformRegistry,
  command: 'rules' | 'presets' | 'config' | 'validate',
  raw: unknown,
  id?: string,
) {
  const result = resolveConfig(platforms, await readOptions(raw))

  if (command === 'validate') {
    process.stdout.write('Configuration is valid\n')

    return
  }

  if (id !== undefined && !Object.hasOwn(result.ruleMetadata, id)) {
    throw new Error(`Unknown rule ${id}`)
  }

  const entries = command === 'rules' ? result.ruleMetadata : result[command]
  const value = id === undefined ? entries : result.ruleMetadata[id]

  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
}

/**
 * Select a compact registry view without exposing host tables or hooks.
 * @param platforms - Default adapters supplied by the entry point.
 * @param raw - Command flags including the optional project config.
 * @param json - Print machine-readable records.
 */
async function listPlatforms(
  platforms: PlatformRegistry,
  raw: unknown,
  json: boolean,
) {
  const options = await readOptions(raw)
  const selected = resolvePlatform(platforms, options)
  const entries = [...platforms, ...(options.platforms ?? [])].map(
    ({ name, defaultOutDir, target }) => ({
      name,
      defaultOutDir,
      target,
      selected: name === selected.name,
    }),
  )
  const output = json
    ? JSON.stringify(entries, null, 2)
    : entries
        .map(item =>
          [
            item.selected ? '*' : ' ',
            item.name,
            item.defaultOutDir,
            item.target,
          ]
            .filter(Boolean)
            .join('  '),
        )
        .join('\n')

  process.stdout.write(`${output}\n`)
}

/**
 * Show the registered configuration example, including plugin option descriptions.
 * @param platforms - Available adapters.
 * @param id - Fully qualified rule name.
 * @param raw - Platform and config flags.
 */
async function explain(platforms: PlatformRegistry, id: string, raw: unknown) {
  const { ruleMetadata } = resolveConfig(platforms, await readOptions(raw))
  const rule = Object.hasOwn(ruleMetadata, id) ? ruleMetadata[id] : undefined

  if (!rule) {
    throw new Error(`Unknown rule ${id}`)
  }

  const { meta, presets, optionSchema, example } = rule
  const lines = [
    `${id}  ${meta.description}`,
    `Category: ${meta.category}  Default severity: ${meta.defaultSeverity}`,
    `Presets: ${presets.join(', ') || 'none'}`,
    `Suggestion: ${meta.suggestion}`,
    ...Object.entries(optionSchema ?? {}).map(
      ([name, field]) => `${name}: ${field.description}`,
    ),
    `Example: { rules: { ${JSON.stringify(id)}: ${JSON.stringify(example)} } }`,
  ]

  process.stdout.write(`${lines.join('\n')}\n`)
}

/**
 * Query commands use the rules and presets for the selected platform.
 * @param cli - Current CLI instance.
 * @param platforms - Platforms supplied by the entry point.
 */
export function registerQueries(
  cli: ReturnType<typeof cac>,
  platforms: PlatformRegistry,
) {
  cli
    .command('platforms', 'List built-in and configured platforms')
    .option('-c, --config <path>', 'Path to the config file')
    .option('--json', 'Print structured platform information')
    .action((raw: { json?: boolean }) =>
      listPlatforms(platforms, raw, raw.json === true),
    )

  cli
    .command('explain <ID>', 'Explain a rule and show a configuration example')
    .option('-c, --config <path>', 'Path to the config file')
    .option('--platform <platform>', 'Target platform')
    .action((id: string, raw: unknown) => explain(platforms, id, raw))

  cli
    .command('rules [ID]', 'Show rule definitions and options')
    .option('-c, --config <path>', 'Path to the config file')
    .option('--platform <platform>', 'Target platform')
    .action((id: string | undefined, raw: unknown) =>
      query(platforms, 'rules', raw, id),
    )

  for (const command of ['presets', 'print-config', 'validate'] as const) {
    const labels = {
      presets: 'List presets',
      'print-config': 'Show the merged configuration',
      validate: 'Validate the configuration',
    }

    cli
      .command(command, labels[command])
      .option('-c, --config <path>', 'Path to the config file')
      .option('--platform <platform>', 'Target platform')
      .action((raw: unknown) =>
        query(platforms, command === 'print-config' ? 'config' : command, raw),
      )
  }
}
