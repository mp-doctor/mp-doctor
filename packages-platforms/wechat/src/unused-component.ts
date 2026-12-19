import { defineRule } from '@mp-doctor/rule-sdk'
import type { ReferenceGraph } from '@mp-doctor/types'

/**
 * Collect tags from the local template and its transitive imports and includes.
 * @param root - Template paired with a page or component manifest.
 * @param graph - Resolved template references.
 * @param tags - Tag names and generic bindings by WXML file.
 * @returns Names visible in this template scope.
 */
function usedTags(
  root: string,
  graph: ReferenceGraph,
  tags: Map<string, Set<string>>,
) {
  const used = new Set<string>()
  const files = new Set([root])

  for (const file of files) {
    for (const name of tags.get(file) ?? []) {
      used.add(name)
    }

    for (const edge of graph.outgoing.get(file) ?? []) {
      if (edge.kind === 'template' && edge.to.endsWith('.wxml')) {
        files.add(edge.to)
      }
    }
  }

  return used
}

/**
 * Check declarations in their own template scopes and account for local overrides of app tags.
 */
export const unusedComponent = defineRule({
  meta: {
    name: 'unused-component',
    description: 'Potentially unused WeChat component',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
    suggestion:
      'Verify dynamic component usage before removing the usingComponents entry.',
  },
  create({ report }) {
    const declarations = new Map<string, Map<string, number>>()
    const tags = new Map<string, Set<string>>()

    return {
      template({ filename }) {
        if (!tags.has(filename)) {
          tags.set(filename, new Set())
        }
      },
      matches: {
        'wechat/component-declaration'({ feature, offset }, file) {
          if (file && feature !== undefined) {
            const local =
              declarations.get(file.filename) ?? new Map<string, number>()

            local.set(feature, offset)
            declarations.set(file.filename, local)
          }
        },
        'wechat/component-use'({ feature }, file) {
          if (file && feature !== undefined) {
            const used = tags.get(file.filename) ?? new Set<string>()

            used.add(feature)
            tags.set(file.filename, used)
          }
        },
      },
      references(graph) {
        const global = new Map(declarations.get('app.json'))

        for (const template of tags.keys()) {
          const file = template.replace(/\.wxml$/, '.json')
          const local = declarations.get(file) ?? new Map<string, number>()
          const used = usedTags(template, graph, tags)

          for (const name of used) {
            if (!local.has(name)) {
              global.delete(name)
            }
          }

          for (const [name, offset] of local) {
            if (!used.has(name) && file !== 'app.json') {
              report({ file, offset, feature: name, confidence: 'medium' })
            }
          }
        }

        if (tags.size) {
          for (const [name, offset] of global) {
            report({
              file: 'app.json',
              offset,
              feature: name,
              confidence: 'medium',
            })
          }
        }
      },
    }
  },
})
