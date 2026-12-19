import { hash } from 'node:crypto'
import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'
import type { Reference, ReferenceGraph } from '@mp-doctor/types'
import { createAnalyzer } from '../analyzer'
import { manifestFields } from './manifest'

/**
 * Keep the first occurrence per destination. Component declarations load the target manifest
 * alongside its script, so connect manifests when checking component registration cycles.
 * @param graph - Resolved imports and registrations.
 * @param file - Current dependency source.
 * @returns Unique outgoing edges that can form a loading cycle.
 */
function dependencies(graph: ReferenceGraph, file: string) {
  const targets = new Map<string, Reference>()

  for (const edge of graph.outgoing.get(file) ?? []) {
    if (edge.kind === 'route' || edge.kind === 'asset') {
      continue
    }

    const to =
      edge.kind === 'component' ? edge.to.replace(/\.js$/, '.json') : edge.to

    if (!targets.has(to)) {
      targets.set(to, { ...edge, to })
    }
  }

  return targets
}

/**
 * Walk the active dependency path iteratively so deep bundles do not exhaust the call stack.
 * @param graph - Resolved occurrences in scan order.
 * @yields One witness per distinct back edge, excluding navigation and resource links.
 */
function* cycles(graph: ReferenceGraph) {
  const visited = new Set<string>()
  const active = new Map<string, number>()
  const path: Reference[] = []
  const stack: { file: string; edges: MapIterator<Reference> }[] = []

  function enter(file: string) {
    visited.add(file)
    active.set(file, stack.length)
    stack.push({ file, edges: dependencies(graph, file).values() })
  }

  for (const root of graph.outgoing.keys()) {
    if (visited.has(root)) {
      continue
    }

    enter(root)

    for (let frame = stack.at(-1); frame; frame = stack.at(-1)) {
      const next = frame.edges.next()

      if (next.done === true) {
        stack.pop()
        path.pop()
        active.delete(frame.file)
        continue
      }

      const edge = next.value
      const index = active.get(edge.to)

      if (index !== undefined) {
        yield [...path.slice(index), edge]
      } else if (!visited.has(edge.to)) {
        path.push(edge)
        enter(edge.to)
      }
    }
  }
}

/**
 * Point to the first dependency and link the remaining imports in traversal order.
 */
export const circularDependency = defineRule({
  meta: {
    name: 'circular-dependency',
    description: 'Circular dependency',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
    suggestion: 'Extract shared code or remove a dependency in the cycle.',
  },
  create({ report }) {
    return {
      analyzer: createAnalyzer,
      references(graph) {
        for (const cycle of cycles(graph)) {
          const first = cycle[0]

          if (!first) {
            continue
          }

          report({
            file: first.from,
            offset: first.offset,
            feature: [first.from, ...cycle.map(edge => edge.to)].join(' -> '),
            relatedLocations: cycle.slice(1).map(({ from, offset, to }) => ({
              file: from,
              offset,
              message: `Depends on ${to}`,
            })),
          })
        }
      },
    }
  },
})

/**
 * Identify the innermost npm package, including scoped names and nested installs.
 * @param filename - Build-relative path with forward slashes.
 * @returns The installation root and package-relative path, excluding source maps.
 */
export function installation(filename: string) {
  // cnpm may prefix the installed name with _alias@version@.
  const match =
    /^((?:.*\/)?(?:miniprogram_npm|node[_-]modules)\/(?:_[^/]+?@[^@/]+@(?=@?[^@/]+\/))?((?:@[^/]+\/)?[^/]+))\/(.+)$/.exec(
      filename,
    )

  if (!match) {
    return undefined
  }

  const [, root = '', name = '', path = ''] = match

  if (!name.startsWith('.') && !path.endsWith('.map')) {
    return {
      root,
      name,
      path,
    }
  }

  return undefined
}

/**
 * Compare complete emitted npm trees, retaining only paths and digests between visits.
 */
export const duplicateDependency = defineRule({
  meta: {
    name: 'duplicate-dependency',
    description: 'Duplicate dependency across packages',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
    suggestion: 'Share the dependency where subpackage isolation allows it.',
  },
  create({ report }) {
    const copies = new Map<
      string,
      { owner: string; name: string; first: string; files: [string, string][] }
    >()

    return {
      beforeFile(file) {
        const location = installation(file.filename)

        if (!location) {
          return
        }

        const { root, name, path } = location
        const copy = copies.get(root) ?? {
          owner: file.package,
          name,
          first: file.filename,
          files: [],
        }

        copy.files.push([path, file.digest?.() ?? hash('sha256', file.code)])
        copies.set(root, copy)
      },
      end() {
        const groups = new Map<
          string,
          { name: string; owners: Map<string, string> }
        >()

        for (const { owner, name, first, files } of copies.values()) {
          // Both scan entry points visit paths in sorted order. The manifest digest also covers the shipped version.
          const key = JSON.stringify([name, files])
          const { owners } = groups.get(key) ?? {
            owners: new Map<string, string>(),
          }

          if (!owners.has(owner)) {
            owners.set(owner, first)
          }

          groups.set(key, { name, owners })
        }

        for (const { name, owners } of groups.values()) {
          const [file, ...others] = owners.values()

          if (file === undefined || !others.length) {
            continue
          }

          report({
            file,
            offset: 0,
            feature: name,
            relatedLocations: others.map(path => ({
              file: path,
              offset: 0,
              message: 'Identical dependency',
            })),
          })
        }
      },
    }
  },
})

/**
 * Compare version strings only at emitted installation roots, retaining one witness per version.
 */
export const multipleDependencyVersions = defineRule({
  meta: {
    name: 'multiple-dependency-versions',
    description: 'Multiple versions of a dependency',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
    suggestion:
      'Align compatible dependency versions and rebuild the packages.',
  },
  create({ report }) {
    const packages = new Map<string, Map<string, string>>()

    return {
      json({ filename, code }) {
        const location = installation(filename)

        if (location?.path !== 'package.json') {
          return
        }

        const { name, version } = manifestFields(code)

        if (typeof version !== 'string' || !version.trim()) {
          return
        }

        const key =
          typeof name === 'string' && name.trim() ? name.trim() : location.name
        const versions = packages.get(key) ?? new Map<string, string>()

        if (!versions.has(version.trim())) {
          versions.set(version.trim(), filename)
        }

        packages.set(key, versions)
      },
      end() {
        for (const [name, versions] of packages) {
          const [first, ...rest] = versions

          if (!first || !rest.length) {
            continue
          }

          report({
            file: first[1],
            offset: 0,
            feature: `${name} (${[...versions.keys()].join(', ')})`,
            relatedLocations: rest.map(([version, file]) => ({
              file,
              offset: 0,
              message: `${name}@${version}`,
            })),
          })
        }
      },
    }
  },
})

/**
 * Compare script bodies after removing source map trailers and empty registration stubs.
 */
export const duplicateScript = defineRule({
  meta: {
    name: 'duplicate-script',
    description: 'Duplicate script',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
    suggestion:
      'Check dynamic loading and package isolation before sharing the script.',
  },
  ...defineRuleOptions({
    minBytes: {
      type: 'integer',
      minimum: 0,
      default: 0,
      description: 'Minimum emitted script size in bytes.',
    },
    ignoreRuntime: {
      type: 'boolean',
      default: false,
      description: 'Skip runtime.js and hashed runtime chunks.',
    },
  }),
  create({ report, options }) {
    const scripts = new Map<string, string[]>()

    return {
      beforeFile(file) {
        if (
          file.kind !== 'script' ||
          file.size < options.minBytes ||
          (options.ignoreRuntime &&
            /(?:^|\/)runtime(?:[.-][a-f0-9]{6,})?\.[cm]?js$/i.test(
              file.filename,
            ))
        ) {
          return
        }

        // The trailing source map URL identifies the output path, not executable content.
        const code = file.code.replace(
          /(?:^|\n)[ \t]*\/\/[#@] sourceMappingURL=[^\r\n]*\s*$/,
          '',
        )

        if (
          !code.trim() ||
          /^\s*(?:['"]use strict['"];?\s*)?(?:Page|Component|App)\(\s*\{\s*\}\s*\);?\s*$/.test(
            code,
          )
        ) {
          return
        }

        const key = hash('sha256', code)
        const paths = scripts.get(key) ?? []

        paths.push(file.filename)
        scripts.set(key, paths)
      },
      end() {
        for (const [original, ...copies] of scripts.values()) {
          if (original === undefined) {
            continue
          }

          for (const file of copies) {
            report({
              file,
              offset: 0,
              feature: `Duplicate of ${original}`,
              relatedLocations: [
                { file: original, offset: 0, message: 'Original script' },
              ],
            })
          }
        }
      },
    }
  },
})
