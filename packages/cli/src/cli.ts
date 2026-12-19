import process from 'node:process'
import { resolveConfig, isScanError } from '@mp-doctor/core'
import type { PlatformRegistry } from '@mp-doctor/types'
import { cac } from 'cac'
import { version } from '../package.json'
import { parseArguments } from './arguments'
import { registerCompare } from './commands/compare'
import { registerDoctor } from './commands/doctor'
import { registerGraph } from './commands/graph'
import { registerInit } from './commands/init'
import { registerQueries } from './commands/query'
import { registerScan } from './commands/scan'
import { registerSize } from './commands/size'
import { registerTrend } from './commands/trend'
import { registerWhy } from './commands/why'
import { readOptions } from './config'
import { logger } from './logger'
import { prompt } from './prompt'

/**
 * Register commands on each run to keep platforms and arguments local to that invocation.
 * @param platforms - Platforms supplied by the entry point.
 * @returns A CLI instance bound to the supplied platforms.
 */
function createCli(platforms: PlatformRegistry) {
  const cli = cac('mp-doctor')

  cli
    .command('prompt <kind>', 'Generate a prompt for writing a rule or plugin')
    .option('--name <name>', 'Short rule name')
    .option('--description <description>', 'Rule requirements')
    .option('--output <file>', 'Write to a new file (default: stdout)')
    .option('-c, --config <path>', 'Path to the config file')
    .option('--platform <platform>', 'Target platform')
    .action(async (kind: string, raw: unknown) => {
      const { adapter, config } = resolveConfig(
        platforms,
        await readOptions(raw),
      )

      prompt(kind, raw, adapter, config)
    })

  registerCompare(cli)
  registerTrend(cli)
  registerWhy(cli, platforms)
  registerDoctor(cli, platforms)
  registerGraph(cli, platforms)
  registerInit(cli, platforms)
  registerQueries(cli, platforms)
  registerSize(cli, platforms)
  registerScan(cli, platforms)

  cli.help()

  return cli
}

/**
 * Parse process arguments and set the exit code based on the scan results.
 * @param platforms - Platforms supplied by the entry point. Standalone calls default to WeChat.
 * @example
 * ```typescript
 * import { runCli } from '@mp-doctor/cli'
 * await runCli()
 * ```
 */
export async function runCli(platforms?: PlatformRegistry) {
  const cli = createCli(
    platforms ?? (await import('@mp-doctor/platforms')).platforms,
  )

  try {
    const { args, options } = parseArguments(cli)

    cli.args = args

    if (options['version'] === true && options['help'] !== true) {
      process.stdout.write(`${version}\n`)
    } else {
      await cli.runMatchedCommand()
    }
  } catch (cause) {
    logger
      .withTag(cli.name)
      .error(cause instanceof Error ? cause.message : String(cause))
    process.exitCode = isScanError(cause) ? 3 : 2
  }
}
