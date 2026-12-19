import { posix } from 'node:path'
import process from 'node:process'
import {
  analyze,
  createReferenceGraph,
  findReferenceChains,
  parseReportReferences,
} from '@mp-doctor/core'
import type { PlatformRegistry, ReferenceChainResult } from '@mp-doctor/types'
import type { cac } from 'cac'
import * as v from 'valibot'
import { readOptions } from '../config'
import { readReport } from '../report'

/**
 * Load a saved graph or run a read-only scan without baseline or report writes.
 * @param platforms - Entry point adapters.
 * @param raw - Command options.
 * @param dir - Optional build directory.
 * @param from - Saved report path.
 * @returns Ordered reference occurrences.
 */
export async function loadReferences(
  platforms: PlatformRegistry,
  raw: unknown,
  dir?: string,
  from?: string,
) {
  if (from !== undefined) {
    const { config, platform } = v.parse(
      v.object({
        config: v.exactOptional(v.string()),
        platform: v.exactOptional(v.string()),
      }),
      raw,
    )

    if ([config, platform, dir].some(value => value !== undefined)) {
      throw new Error(
        'Use --from without a build directory, --config or --platform',
      )
    }

    return readReport(from, parseReportReferences)
  }

  const options = await readOptions(raw, dir)

  delete options.baseline
  delete options.updateBaseline

  return (
    analyze(platforms, {
      ...options,
      reports: [],
      reportOptions: { ...options.reportOptions, includeReferences: true },
    }).references ?? []
  )
}

/**
 * Show each path from the earliest known referrer to the requested file.
 * @param result - Bounded chain query.
 * @returns Lines with edge types and zero-based offsets.
 */
function formatChains({ file, chains, truncated }: ReferenceChainResult) {
  if (!chains.length) {
    return `No incoming static references to ${file}`
  }

  const lines = chains.map(chain => {
    const prefix = chain.reason === 'root' ? '' : `[${chain.reason}] `

    return (
      prefix +
      chain.references
        .map(edge => `${edge.from} --${edge.kind}@${edge.offset}--> `)
        .join('') +
      file
    )
  })

  if (truncated) {
    lines.push(
      'Results truncated. Increase --limit or --max-depth to see more.',
    )
  }

  return lines.join('\n')
}

/**
 * Register a graph query that works with either local artifacts or a saved JSON report.
 * @param cli - Current command registry.
 * @param platforms - Entry point adapters.
 */
export function registerWhy(
  cli: ReturnType<typeof cac>,
  platforms: PlatformRegistry,
) {
  cli
    .command(
      'why <file> [outDir]',
      'Show incoming static reference chains for a build-relative file',
    )
    .option('-c, --config <path>', 'Path to the config file')
    .option('--platform <platform>', 'Target platform')
    .option(
      '--from <report>',
      'Read a JSON report with references instead of scanning',
    )
    .option('--limit <count>', 'Maximum number of paths (default: 50)')
    .option('--max-depth <count>', 'Maximum edges per path (default: 100)')
    .option('--json', 'Print structured chains')
    .action(async (file: string, dir: string | undefined, raw: unknown) => {
      const { from, json, ...limits } = v.parse(
        v.object({
          from: v.exactOptional(v.string()),
          json: v.optional(v.boolean(), false),
          limit: v.exactOptional(v.number()),
          maxDepth: v.exactOptional(v.number()),
        }),
        raw,
      )

      const target = posix.normalize(file.replaceAll('\\', '/'))

      if (
        target === '..' ||
        target.startsWith('../') ||
        posix.isAbsolute(target) ||
        /^[A-Za-z]:\//.test(target)
      ) {
        throw new Error('Expected a build-relative file path')
      }

      const graph = createReferenceGraph(
        await loadReferences(platforms, raw, dir, from),
      )
      const result = findReferenceChains(graph, target, limits)

      process.stdout.write(
        `${json ? JSON.stringify(result, null, 2) : formatChains(result)}\n`,
      )
    })
}
