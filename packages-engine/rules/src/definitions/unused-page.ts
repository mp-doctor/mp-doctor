import { posix } from 'node:path'
import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'
import type { ReferenceGraph } from '@mp-doctor/types'
import { createAnalyzer } from '../analyzer'
import { manifestFields } from './manifest'
import { routeHints } from './route-hints'

/**
 * Resolve the explicit launch page or the first main page.
 * @param code - Application manifest.
 * @returns Normalized page stem when a launch page is known.
 */
function launchPage(code: string) {
  const { entryPagePath, pages } = manifestFields(code)
  const first: unknown = entryPagePath ?? (Array.isArray(pages) && pages[0])

  return typeof first === 'string' && first
    ? posix.normalize(first.replace(/^\//, ''))
    : undefined
}

/**
 * Expand each dynamic prefix only once as reachable files are visited.
 * @param pages - Registered script destinations.
 * @param byFile - Hints from script and template visitors.
 * @param enter - Mark a page and its siblings reachable.
 * @returns A visitor for one reachable file.
 */
function routeFollower(
  pages: { to: string }[],
  byFile: Map<string, ReturnType<typeof routeHints>>,
  enter: (path: string) => void,
) {
  const checked = new Set<string>()

  return function followHints(file: string) {
    const hints = byFile.get(file)

    if (!hints) {
      return
    }

    hints.exact.forEach(enter)

    for (const prefix of hints.prefixes) {
      if (!prefix || checked.has(prefix)) {
        continue
      }

      checked.add(prefix)

      for (const page of pages) {
        const path = page.to.slice(0, -3)

        if (path.startsWith(prefix)) {
          enter(path)
        }
      }
    }
  }
}

/**
 * Distinguish page declarations from tab and launch links by their paired script and template offsets.
 * @param graph - Resolved project links.
 * @param siblings - Selected text paths by entry stem.
 * @param launch - Application launch page.
 * @param routes - External entries and per-file route hints.
 * @returns Page declarations outside the reachable navigation graph.
 */
function unused(
  graph: ReferenceGraph,
  siblings: Map<string, string[]>,
  launch: string,
  routes: {
    entries: string[]
    hints: Map<string, ReturnType<typeof routeHints>>
  },
) {
  const manifest = graph.outgoing.get('app.json') ?? []
  const declarations = new Set(
    manifest.filter(edge => edge.kind === 'template').map(edge => edge.offset),
  )
  const pages = manifest.filter(
    edge => edge.kind === 'route' && declarations.has(edge.offset),
  )
  const seen = new Set<string>()

  function enter(base: string) {
    for (const path of siblings.get(base) ?? []) {
      seen.add(path)
    }
  }

  enter('app')
  enter('custom-tab-bar/index')
  enter(launch)

  for (const entry of routes.entries) {
    enter(entry)
  }

  const followHints = routeFollower(pages, routes.hints, enter)

  // An isolated cycle of pages cannot be opened from a static application entry.
  for (const file of seen) {
    followHints(file)

    for (const edge of graph.outgoing.get(file) ?? []) {
      if (file === 'app.json' && declarations.has(edge.offset)) {
        continue
      }

      seen.add(edge.to)

      if (edge.kind === 'component' || edge.kind === 'route') {
        enter(edge.to.replace(/\.js$/, ''))
      }
    }
  }

  return pages.filter(
    edge =>
      !seen.has(edge.to) &&
      siblings.get(edge.to.slice(0, -3))?.includes(edge.to) === true,
  )
}

/**
 * Report registered pages with no known path from an application entry.
 */
export const unusedPage = defineRule({
  meta: {
    name: 'unused-page',
    description: 'Potentially unused page',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
    suggestion:
      'Check dynamic routes and external entry points before removing the page.',
  },
  ...defineRuleOptions({
    entries: {
      type: 'string',
      default: '',
      description:
        'Comma-separated external entry page paths, including subpackage roots.',
    },
  }),
  create({ report, options }) {
    const entries = options.entries
      .split(',')
      .map(path => path.trim().replace(/^\//, ''))
      .filter(Boolean)
    const hints = new Map<string, ReturnType<typeof routeHints>>()
    let launch: string | undefined
    const siblings = new Map<string, string[]>()

    return {
      analyzer: createAnalyzer,
      beforeFile(file) {
        if (file.kind === 'asset') {
          return
        }

        const base = file.filename.replace(/\.[^./]+$/, '')
        const paths = siblings.get(base) ?? []

        paths.push(file.filename)
        siblings.set(base, paths)

        if (file.filename === 'app.json') {
          launch = launchPage(file.code)
        }
      },
      script(file) {
        hints.set(file.filename, routeHints(file))
      },
      template(file) {
        hints.set(file.filename, routeHints(file))
      },
      references(graph) {
        if (launch === undefined) {
          return
        }

        for (const { to, offset } of unused(graph, siblings, launch, {
          entries,
          hints,
        })) {
          report({
            file: 'app.json',
            offset,
            feature: to.slice(0, -3),
            confidence: 'medium',
          })
        }
      },
    }
  },
})
