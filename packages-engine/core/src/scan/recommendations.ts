import type { ArtifactSize, SizeRecommendation } from '@mp-doctor/types'
import { dependencyName } from '../diagnostics/location'

/**
 * Propagate package ownership through main-package imports until stable.
 * @param main - Selected main artifacts.
 * @param entries - Main entry stems, including manifest pages.
 * @param graph - Internal loads and external imports into the main package.
 * @param siblings - Main artifacts grouped by extensionless path.
 * @returns Consumer root per path, empty for shared and untraced files.
 */
export function consumers(
  main: ArtifactSize[],
  entries: Set<string>,
  graph: {
    outgoing: Map<string, Set<string>>
    imports: Map<string, Set<string>>
  },
  siblings: Map<string, ArtifactSize[]>,
) {
  const owners = new Map<string, string>()
  // Bundler bootstraps may be invoked by injected code without a visible import.
  const runtimes = main.values().filter(item => isRuntime(item.file))
  const queue: string[] = []

  // The empty root also marks shared or unknown ownership. Each path can
  // transition from unseen to one consumer and then to shared at most once.
  function mark(path: string, root: string) {
    const previous = owners.get(path)

    if (previous === root || previous === '') {
      return
    }

    owners.set(path, previous === undefined ? root : '')
    queue.push(path)
  }

  function propagate() {
    for (const path of queue) {
      for (const target of graph.outgoing.get(path) ?? []) {
        mark(target, owners.get(path) ?? '')
      }
    }

    queue.length = 0
  }

  for (const [root, targets] of graph.imports) {
    for (const target of targets) {
      mark(target, root)
    }
  }

  runtimes.forEach(item => mark(item.file, ''))

  for (const entry of entries) {
    for (const item of siblings.get(entry) ?? []) {
      mark(item.file, '')
    }
  }

  propagate()

  // An untraced main script may be loaded dynamically. Protect its dependencies.
  for (const item of main) {
    if (!owners.has(item.file)) {
      mark(item.file, '')
    }
  }

  propagate()

  return owners
}

/**
 * Match the shared runtime chunks excluded by the duplicate script rule.
 * @param file - Build-relative script path.
 * @returns Whether the script can bootstrap multiple entries.
 */
function isRuntime(file: string) {
  return /(?:^|\/)runtime(?:[.-][a-f0-9]{6,})?\.[cm]?js$/i.test(file)
}

/**
 * Keep npm installations and component siblings atomic. If any member is
 * protected, none of its peers can move separately.
 * @param main - Main files excluding source maps.
 * @param siblings - Text artifacts grouped by stem.
 * @param owners - Exclusive consumers identified by graph traversal.
 * @returns Undirected links between eligible members.
 */
function candidates(
  main: ArtifactSize[],
  siblings: Map<string, ArtifactSize[]>,
  owners: Map<string, string>,
) {
  const links = new Map<string, Set<string>>()
  const packages = Map.groupBy(main, item => dependencyName(item.file))

  packages.delete(undefined)

  for (const item of main) {
    if (owners.get(item.file) !== '') {
      links.set(item.file, new Set())
    }
  }

  for (const group of [...siblings.values(), ...packages.values()]) {
    const first = group[0]

    if (!first) {
      continue
    }

    if (group.some(item => owners.get(item.file) !== owners.get(first.file))) {
      for (const item of group) {
        links.delete(item.file)
      }

      continue
    }

    for (const item of group) {
      links.get(first.file)?.add(item.file)
      links.get(item.file)?.add(first.file)
    }
  }

  return links
}

/**
 * Visit connected candidates iteratively so cycles and shared descendants count once.
 * @param links - Mutable undirected adjacency list consumed during traversal.
 * @param start - First candidate in scan order.
 * @returns All files that must be assessed in the same action.
 */
function connected(links: Map<string, Set<string>>, start: string) {
  const paths = new Set([start])

  for (const file of paths) {
    for (const next of links.get(file) ?? []) {
      if (links.has(next)) {
        paths.add(next)
      }
    }

    links.delete(file)
  }

  return [...paths].toSorted()
}

/**
 * Combine exclusive static loads, cycles and related artifacts into disjoint actions.
 * @param main - Selected main package files.
 * @param owners - Exclusive consumer roots, empty for protected files.
 * @param loads - Static main file loads including component siblings.
 * @param siblings - Main artifacts grouped by stem.
 * @returns Candidate moves before budget and platform checks.
 */
export function migrations(
  main: ArtifactSize[],
  owners: Map<string, string>,
  loads: Map<string, Set<string>>,
  siblings: Map<string, ArtifactSize[]>,
) {
  const links = candidates(
    main.filter(item => !item.file.endsWith('.map')),
    siblings,
    owners,
  )
  const bytes = new Map<string, number>()

  for (const item of main) {
    bytes.set(item.file, item.bytes)
  }

  const moves: SizeRecommendation[] = []

  connectLoads(links, loads)

  for (const path of links.keys()) {
    const files = connected(links, path)
    const dependencies = [
      ...new Set(files.map(dependencyName).filter(name => name !== undefined)),
    ]
    const estimatedBytes = files.reduce(
      (sum, file) => sum + (bytes.get(file) ?? 0),
      0,
    )

    if (estimatedBytes) {
      moves.push({
        kind: dependencies.length ? 'move-dependency' : 'move-file',
        scope: 'main',
        target: owners.get(path) ?? '',
        files,
        estimatedBytes,
        ...(dependencies.length && {
          dependencies,
          dependency: dependencies.join(', '),
        }),
      })
    }
  }

  return moves
}

/**
 * Join eligible consumers with their dependencies in both traversal directions.
 * @param links - Candidate adjacency lists.
 * @param loads - Directed static loads.
 */
function connectLoads(
  links: Map<string, Set<string>>,
  loads: Map<string, Set<string>>,
) {
  for (const [from, targets] of loads) {
    if (!links.has(from)) {
      continue
    }

    for (const to of targets) {
      if (links.has(to)) {
        links.get(from)?.add(to)
        links.get(to)?.add(from)
      }
    }
  }
}
