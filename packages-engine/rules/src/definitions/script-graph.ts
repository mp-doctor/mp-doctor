import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'
import type { Reference, ReferenceGraph } from '@mp-doctor/types'
import { createAnalyzer } from '../analyzer'
import { installation } from './dependencies'

/**
 * Keep application, page and component scripts, including additional runtime entries.
 * @param graph - Resolved build links.
 * @param entries - Comma-separated script paths.
 * @returns Known entry scripts, each starting at depth zero.
 */
function roots(graph: ReferenceGraph, entries: string) {
  const result = new Set(['app.js', 'custom-tab-bar/index.js'])

  for (const entry of entries.split(',')) {
    const path = entry.trim().replace(/^\//, '')

    if (path) {
      result.add(path)
    }
  }

  for (const [file, edges] of graph.incoming) {
    if (
      edges.some(edge => edge.kind === 'component' || edge.kind === 'route')
    ) {
      result.add(file)
    }
  }

  return result
}

/**
 * Flag selected scripts with no incoming link from another file or known runtime entry.
 */
export const unusedScript = defineRule({
  meta: {
    name: 'unused-script',
    description: 'Potentially unused script',
    suggestion:
      'Check runtime loaders and declare extra entry scripts before removal.',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
  },
  ...defineRuleOptions({
    entries: {
      type: 'string',
      default: '',
      description:
        'Comma-separated additional entry script paths with extensions.',
    },
    includeDependencies: {
      type: 'boolean',
      default: false,
      description: 'Check scripts inside npm installations.',
    },
  }),
  create({ report, options }) {
    const scripts = new Set<string>()

    return {
      analyzer: createAnalyzer,
      beforeFile(file) {
        if (
          file.kind === 'script' &&
          (options.includeDependencies || !installation(file.filename))
        ) {
          scripts.add(file.filename)
        }
      },
      references(graph) {
        const entries = roots(graph, options.entries)

        for (const file of scripts) {
          if (
            entries.has(file) ||
            graph.incoming.get(file)?.some(edge => edge.from !== file) === true
          ) {
            continue
          }

          report({ file, offset: 0, feature: file, confidence: 'medium' })
        }
      },
    }
  },
})

/**
 * Breadth-first traversal gives each script its shortest load distance and terminates on cycles.
 * @param graph - Static dependency occurrences in source order.
 * @param entries - Additional runtime roots.
 * @param maximum - Allowed import hops from any entry.
 * @yields First edges crossing the depth limit with a shortest path witness.
 */
function* crossings(graph: ReferenceGraph, entries: string, maximum: number) {
  const queue = roots(graph, entries)
  const depth = new Map(Array.from(queue, file => [file, 0]))
  const parents = new Map<string, Reference>()

  for (const file of queue) {
    const distance = depth.get(file) ?? 0

    for (const edge of graph.outgoing.get(file) ?? []) {
      if (
        (edge.kind !== 'import' && edge.kind !== 'require') ||
        depth.has(edge.to)
      ) {
        continue
      }

      depth.set(edge.to, distance + 1)
      parents.set(edge.to, edge)

      if (distance < maximum) {
        queue.add(edge.to)
        continue
      }

      const chain = [edge]

      for (
        let parent = parents.get(file);
        parent;
        parent = parents.get(parent.from)
      ) {
        chain.push(parent)
      }

      yield { path: chain.toReversed(), last: edge }
    }
  }
}

/**
 * Report the first excessive script hop on each distinct shortest path.
 */
export const deepDependency = defineRule({
  meta: {
    name: 'deep-dependency',
    description: 'Deep script dependency chain',
    suggestion:
      'Review intermediate modules and remove unnecessary forwarding layers.',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
  },
  ...defineRuleOptions({
    maxDepth: {
      type: 'integer',
      minimum: 0,
      default: 10,
      description: 'Maximum import or require hops from an entry script.',
    },
    entries: {
      type: 'string',
      default: '',
      description:
        'Comma-separated additional entry script paths with extensions.',
    },
  }),
  create({ report, options }) {
    return {
      analyzer: createAnalyzer,
      references(graph) {
        for (const { path, last } of crossings(
          graph,
          options.entries,
          options.maxDepth,
        )) {
          report({
            file: last.from,
            offset: last.offset,
            feature: [...path.map(edge => edge.from), last.to].join(' -> '),
            relatedLocations: path.slice(0, -1).map(edge => ({
              file: edge.from,
              offset: edge.offset,
              message: `Loads ${edge.to}`,
            })),
          })
        }
      },
    }
  },
})
