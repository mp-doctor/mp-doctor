import process from 'node:process'
import type { PlatformRegistry, Reference } from '@mp-doctor/types'
import type { cac } from 'cac'
import * as v from 'valibot'
import { loadReferences } from './why'

/**
 * Preserve repeated edges and quote paths as Graphviz identifiers.
 * @param references - Ordered static reference occurrences.
 * @returns A directed DOT document.
 */
function dot(references: Reference[]) {
  const edges = references.map(
    ({ from, to, kind, offset }) =>
      `  ${JSON.stringify(from)} -> ${JSON.stringify(to)} [label="${kind} @${offset}"];`,
  )

  return ['digraph dependencies {', ...edges, '}'].join('\n')
}

/**
 * Export the same edges used by the offline reference explorer.
 * @param cli - Command registry.
 * @param platforms - Available adapters.
 */
export function registerGraph(
  cli: ReturnType<typeof cac>,
  platforms: PlatformRegistry,
) {
  cli
    .command('graph [outDir]', 'Export static dependencies as Graphviz DOT')
    .option('-c, --config <path>', 'Path to the config file')
    .option('--platform <platform>', 'Target platform')
    .option('--from <path>', 'Read a JSON report containing references')
    .option('--json', 'Print a JSON graph instead of DOT')
    .action(async (dir: string | undefined, raw: unknown) => {
      const { from, json } = v.parse(
        v.object({
          from: v.optional(v.string()),
          json: v.optional(v.boolean(), false),
        }),
        raw,
      )

      const references = await loadReferences(platforms, raw, dir, from)
      const output = json
        ? JSON.stringify({ references }, null, 2)
        : dot(references)

      process.stdout.write(`${output}\n`)
    })
}
