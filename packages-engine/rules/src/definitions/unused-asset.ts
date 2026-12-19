import { posix } from 'node:path'
import { defineRule } from '@mp-doctor/rule-sdk'
import type { ReferenceGraph } from '@mp-doctor/types'
import { createAnalyzer } from '../analyzer'

/**
 * Restrict suggestions to media and fonts, leaving generated metadata and executable assets alone.
 */
const media =
  /\.(?:png|jpe?g|webp|gif|svg|bmp|ico|avif|mp[34]|wav|ogg|m4a|aac|webm|mov|ttf|otf|woff2?)$/i

/**
 * Preserve literal fragments even when a binding contains its own quoted strings.
 * @param filename - Source path for resolving relative fragments.
 * @param code - Original artifact text.
 * @param prefixes - Candidate path starts.
 * @param suffixes - Candidate filenames following a computed directory.
 */
function dynamicPaths(
  filename: string,
  code: string,
  prefixes: string[],
  suffixes: string[],
) {
  // Preserve known file endings when a runtime directory precedes the filename.
  for (const match of code.matchAll(
    /(?:\+\s*["'`]|\}\}?)([\w./-]+\.[a-z0-9]+)(?=[?#"'`])/gi,
  )) {
    if (match[1] !== undefined && media.test(match[1])) {
      suffixes.push(match[1])
    }
  }

  // Nested quotes in template expressions can hide the outer path prefix.
  for (const match of code.matchAll(/["'`]([\w./-]+)(?=\{\{|\$\{)/g)) {
    const prefix = match[1]

    if (prefix !== undefined) {
      prefixes.push(posix.normalize(prefix.replace(/^\//, '')))

      if (!prefix.startsWith('/')) {
        prefixes.push(posix.join(posix.dirname(filename), prefix))
      }
    }
  }
}

/**
 * Collect literal paths outside import syntax and preserve directories with dynamic filenames.
 * @param filename - File containing the path.
 * @param code - Original text without the BOM.
 * @returns Static paths, root-relative prefixes and literal filename suffixes.
 */
function literals(filename: string, code: string) {
  const paths: string[] = []
  const prefixes: string[] = []
  const suffixes: string[] = []

  dynamicPaths(filename, code, prefixes, suffixes)

  for (const match of code.matchAll(/(["'`])([^"'`\r\n]+)\1(\s*\+)?/g)) {
    const [, , value = ''] = match

    if (/^(?:[\w-]+:|\/\/)/.test(value)) {
      continue
    }

    const prefix = value.replace(/(?:\{\{|\$\{).*/, '')
    const path = prefix.replace(/[?#].*/, '')
    const dynamic = prefix !== value || match[3] !== undefined

    if (!path || (dynamic ? !/[\w/-]/.test(path) : !media.test(path))) {
      continue
    }

    const list = dynamic ? prefixes : paths

    list.push(posix.normalize(path.replace(/^\//, '')))

    if (!path.startsWith('/')) {
      list.push(posix.join(posix.dirname(filename), path))
    }
  }

  return {
    paths,
    prefixes,
    suffixes,
  }
}

/**
 * Follow declared entries and load their adjacent scripts, manifests, templates and styles together.
 * @param graph - Resolved project references.
 * @param siblings - Selected text files grouped by extensionless path.
 * @returns Reachable files, falling back to all text files for partial builds without page entries.
 */
function reachable(graph: ReferenceGraph, siblings: Map<string, string[]>) {
  const seen = new Set<string>()

  function entry(file: string) {
    for (const path of siblings.get(file.replace(/\.[^./]+$/, '')) ?? []) {
      seen.add(path)
    }
  }

  if (
    (graph.outgoing.get('app.json') ?? []).some(
      edge => edge.kind === 'route' || edge.kind === 'template',
    )
  ) {
    entry('app.json')
    entry('custom-tab-bar/index.js')
  } else {
    for (const group of siblings.values()) {
      for (const path of group) {
        seen.add(path)
      }
    }
  }

  // Set iteration visits newly discovered files once, including those in cycles.
  for (const file of seen) {
    for (const { to, kind } of graph.outgoing.get(file) ?? []) {
      seen.add(to)

      if (['component', 'route', 'template'].includes(kind)) {
        entry(to)
      }
    }
  }

  return seen
}

/**
 * Report media without a reachable static reference or matching dynamic path fragments.
 */
export const unusedAsset = defineRule({
  meta: {
    name: 'unused-asset',
    description: 'Potentially unused asset',
    category: 'dependency',
    defaultSeverity: 'warn',
    recommended: false,
    suggestion: 'Check dynamic paths before removing the asset.',
  },
  create({ report }) {
    const assets = new Set<string>()
    const siblings = new Map<string, string[]>()
    const hints = new Map<string, ReturnType<typeof literals>>()

    return {
      analyzer: createAnalyzer,
      beforeFile({ filename, kind, code }) {
        if (kind === 'asset') {
          if (media.test(filename)) {
            assets.add(filename)
          }

          return
        }

        const base = filename.replace(/\.[^./]+$/, '')
        const group = siblings.get(base) ?? []

        group.push(filename)
        siblings.set(base, group)
        hints.set(filename, literals(filename, code))
      },
      references(graph) {
        const suffixes = new Set<string>()
        const prefixes = new Set<string>()

        for (const file of reachable(graph, siblings)) {
          assets.delete(file)
          const hint = hints.get(file)

          if (!hint) {
            continue
          }

          for (const path of hint.paths) {
            assets.delete(path)
          }

          for (const suffix of hint.suffixes) {
            suffixes.add(suffix)
          }

          for (const prefix of hint.prefixes) {
            prefixes.add(prefix)
          }
        }

        const dynamic = [...prefixes]

        for (const file of assets) {
          if (
            !dynamic.some(prefix => file.startsWith(prefix)) &&
            !suffixes.values().some(suffix => `/${file}`.endsWith(suffix))
          ) {
            report({ file, offset: 0, feature: file, confidence: 'medium' })
          }
        }
      },
    }
  },
})
