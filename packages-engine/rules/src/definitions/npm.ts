import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'
import type { RuleFile, ReferenceGraph } from '@mp-doctor/types'
import { createAnalyzer } from '../analyzer'
import { installation } from './dependencies'

/**
 * Group selected bytes under the innermost installation, excluding nested installs and maps.
 * @returns A file visitor and an index keyed by the full installation root.
 */
function installations() {
  const groups = new Map<
    string,
    { name: string; bytes: number; first: string; owner: string }
  >()

  function collect(file: RuleFile) {
    const location = installation(file.filename)

    if (!location) {
      return
    }

    const { root, name } = location
    const group = groups.get(root) ?? {
      name,
      bytes: 0,
      first: file.filename,
      owner: file.package,
    }

    group.bytes += file.size
    groups.set(root, group)
  }

  return {
    groups,
    collect,
  }
}

/**
 * Measure a complete npm installation even when each individual file is small.
 */
export const largeDependency = defineRule({
  meta: {
    name: 'large-dependency',
    description: 'Large npm dependency',
    suggestion:
      'Review the emitted files and import only the required modules.',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
  },
  ...defineRuleOptions({
    maxBytes: {
      type: 'integer',
      minimum: 1,
      default: 500 * 1024,
      description:
        'Maximum bytes per installed dependency, excluding source maps.',
    },
  }),
  create({ report, options }) {
    const { groups, collect } = installations()

    return {
      beforeFile: collect,
      end() {
        for (const { name, bytes, first } of groups.values()) {
          if (bytes > options.maxBytes) {
            report({
              file: first,
              offset: 0,
              feature: `${name}: ${bytes} B > ${options.maxBytes} B`,
            })
          }
        }
      },
    }
  },
})

/**
 * Keep one direct import witness per external owner. Internal edges cannot establish demand.
 * @param graph - Resolved static references.
 * @param owners - Selected files and their package roots.
 * @returns Importers by installation root and package.
 */
function consumers(graph: ReferenceGraph, owners: Map<string, string>) {
  const result = new Map<
    string,
    Map<string, { file: string; offset: number }>
  >()

  for (const [file, edges] of graph.outgoing) {
    const owner = owners.get(file)

    if (owner === undefined) {
      continue
    }

    const source = installation(file)

    for (const edge of edges) {
      const target = installation(edge.to)

      if (!target || source?.root === target.root || edge.kind === 'route') {
        continue
      }

      const uses =
        result.get(target.root) ??
        new Map<string, { file: string; offset: number }>()

      if (!uses.has(owner)) {
        uses.set(owner, { file, offset: edge.offset })
      }

      result.set(target.root, uses)
    }
  }

  return result
}

/**
 * Suggest moving only main installations with one known subpackage consumer.
 */
export const mainPackageDependency = defineRule({
  meta: {
    name: 'main-package-dependency',
    description: 'Main dependency used by one subpackage',
    suggestion:
      'Verify dynamic imports and package isolation before moving this dependency.',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
  },
  ...defineRuleOptions({
    minBytes: {
      type: 'integer',
      minimum: 0,
      default: 0,
      description: 'Minimum installation size in bytes for a move suggestion.',
    },
  }),
  create({ report, options }) {
    const { groups, collect } = installations()
    const owners = new Map<string, string>()

    return {
      analyzer: createAnalyzer,
      beforeFile(file) {
        owners.set(file.filename, file.package)
        collect(file)
      },
      references(graph) {
        const imports = consumers(graph, owners)

        for (const [root, group] of groups) {
          const uses = imports.get(root)

          if (
            group.owner ||
            group.bytes < options.minBytes ||
            uses?.size !== 1 ||
            uses.has('')
          ) {
            continue
          }

          for (const [owner, location] of uses) {
            report({
              file: group.first,
              offset: 0,
              feature: `${group.name} → ${owner} (${group.bytes} B)`,
              confidence: 'medium',
              relatedLocations: [
                { ...location, message: 'Subpackage reference' },
              ],
            })
          }
        }
      },
    }
  },
})
