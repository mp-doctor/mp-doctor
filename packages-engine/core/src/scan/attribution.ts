import type {
  ArtifactSize,
  PackageReference,
  Reference,
} from '@mp-doctor/types'
import { dependencyName } from '../diagnostics/location'
import { consumers, migrations } from './recommendations'

/**
 * Group direct crossings by ordered package pair and count each target's bytes once per pair.
 * @param files - Selected artifacts keyed by path.
 * @param edges - Resolved links excluding manifest page declarations.
 * @returns Crossings in first occurrence order.
 */
function crossings(files: Map<string, ArtifactSize>, edges: Reference[]) {
  const groups = new Map<
    string,
    { summary: PackageReference; targets: Set<string> }
  >()

  for (const edge of edges) {
    const from = files.get(edge.from)?.package
    const target = files.get(edge.to)

    if (from === undefined || !target || from === target.package) {
      continue
    }

    const to = target.package
    const key = JSON.stringify([from, to])
    const group = groups.get(key) ?? {
      summary: { from, to, references: 0, files: 0, bytes: 0 },
      targets: new Set<string>(),
    }

    group.summary.references++

    if (!group.targets.has(target.file)) {
      group.targets.add(target.file)
      group.summary.files++
      group.summary.bytes += target.bytes
    }

    groups.set(key, group)
  }

  return [...groups.values()].map(group => group.summary)
}

/**
 * Match a page or component with its adjacent text artifacts.
 * @param file - Artifact path.
 * @returns Extensionless entry path.
 */
function stem(file: string) {
  return file.replace(/\.[^./]+$/, '')
}

/**
 * Follow load edges within the main package independently for each entry.
 * @param main - Selected main package files.
 * @param entries - Application and page stems.
 * @param outgoing - Main-package loads with component siblings expanded.
 * @param siblings - Main artifacts grouped by extensionless path.
 * @returns One row per reachable file, including all entry paths.
 */
function sources(
  main: ArtifactSize[],
  entries: Set<string>,
  outgoing: Map<string, Set<string>>,
  siblings: Map<string, ArtifactSize[]>,
) {
  const origins = new Map<string, string[]>()

  for (const entry of entries) {
    const seen = new Set<string>()

    for (const item of siblings.get(entry) ?? []) {
      seen.add(item.file)
    }

    // Each newly discovered path is visited once per entry, including cyclic imports.
    for (const file of seen) {
      // Only main-package targets enter this traversal. Allocate lists on first reach.
      const roots = origins.get(file) ?? []

      roots.push(entry)
      origins.set(file, roots)

      for (const target of outgoing.get(file) ?? []) {
        seen.add(target)
      }
    }
  }

  return main.flatMap(({ file, bytes }) => {
    const roots = origins.get(file)
    const dependency = dependencyName(file)

    return roots && roots.length > 0
      ? [
          {
            file,
            bytes,
            entries: roots,
            ...(dependency !== undefined && { dependency }),
          },
        ]
      : []
  })
}

/**
 * Expand component loads to sibling artifacts and ignore navigation between pages.
 * @param files - Selected artifacts by path.
 * @param edges - References without page declarations.
 * @param siblings - Main artifacts grouped by extensionless path.
 * @returns Main edges by file and external imports grouped by subpackage.
 */
function mainLoads(
  files: Map<string, ArtifactSize>,
  edges: Reference[],
  siblings: Map<string, ArtifactSize[]>,
) {
  const outgoing = new Map<string, Set<string>>()
  const imports = new Map<string, Set<string>>()

  for (const edge of edges) {
    if (edge.kind === 'route' || files.get(edge.to)?.package !== '') {
      continue
    }

    // Only the owning package matters for imports from outside the main graph.
    // Many pages can share one target without creating one adjacency set per page.
    const root = files.get(edge.from)?.package
    const targets =
      root === ''
        ? targetsFor(outgoing, edge.from)
        : targetsFor(imports, root ?? '')

    targets.add(edge.to)

    if (edge.kind === 'component') {
      siblings.get(stem(edge.to))?.forEach(sibling => targets.add(sibling.file))
    }
  }

  return {
    outgoing,
    imports,
  }
}

/**
 * Separate manifest entry declarations from load dependencies before aggregating bytes.
 * @param artifacts - Selected files in scan order.
 * @param references - Complete reference stream including cached occurrences.
 * @returns Main package attribution and directed package totals.
 */
export function attribution(
  artifacts: ArtifactSize[],
  references: Reference[],
) {
  const files = new Map<string, ArtifactSize>()

  for (const item of artifacts) {
    files.set(item.file, item)
  }

  const entries = new Set(['app', 'custom-tab-bar/index'])
  const edges: Reference[] = []

  for (const edge of references) {
    if (
      edge.from === 'app.json' &&
      (edge.kind === 'route' || edge.kind === 'template')
    ) {
      if (files.get(edge.to)?.package === '') {
        entries.add(stem(edge.to))
      }
    } else {
      edges.push(edge)
    }
  }

  const main = artifacts.filter(item => item.package === '')
  const siblings = Map.groupBy(
    main.filter(item => item.kind !== 'asset'),
    item => stem(item.file),
  )

  const graph = mainLoads(files, edges, siblings)

  return {
    moves: migrations(
      main,
      consumers(main, entries, graph, siblings),
      graph.outgoing,
      siblings,
    ),
    mainPackageSources: sources(main, entries, graph.outgoing, siblings),
    packageReferences: crossings(files, edges),
  }
}

/**
 * Allocate an adjacency set only once per main file or importing package.
 * @param index - File or package adjacency list.
 * @param key - Referring file or package root.
 * @returns Mutable set of distinct main-package targets.
 */
function targetsFor(index: Map<string, Set<string>>, key: string) {
  let targets = index.get(key)

  if (!targets) {
    targets = new Set()
    index.set(key, targets)
  }

  return targets
}
