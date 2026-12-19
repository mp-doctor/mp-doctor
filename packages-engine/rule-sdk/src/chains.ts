import type {
  Reference,
  ReferenceChain,
  ReferenceChainOptions,
  ReferenceChainResult,
  ReferenceGraph,
} from '@mp-doctor/types'

/**
 * Yield completed paths lazily so a result limit also bounds work on branching graphs.
 * @param graph - Indexed occurrences in scan order.
 * @param file - Requested target.
 * @param maxDepth - Maximum edges to retain per path.
 * @yields Completed paths in depth-first order.
 */
function* walk(
  graph: ReferenceGraph,
  file: string,
  maxDepth: number,
): Generator<ReferenceChain> {
  function incoming(name: string) {
    return graph.incoming.get(name) ?? []
  }

  const path: Reference[] = []
  const active = new Set([file])
  // Keep one iterator per level so long dependency chains do not consume the call stack.
  const stack = [incoming(file).values()]

  while (stack.length) {
    const edge = stack.at(-1)?.next().value

    if (!edge) {
      stack.pop()
      const previous = path.pop()

      if (previous) {
        active.delete(previous.from)
      }

      continue
    }

    const parents = incoming(edge.from)
    let reason: ReferenceChain['reason'] = 'root'

    if (active.has(edge.from)) {
      reason = 'cycle'
    } else if (parents.length && path.length + 1 < maxDepth) {
      active.add(edge.from)
      path.push(edge)
      stack.push(parents.values())
      continue
    } else if (parents.length) {
      reason = 'depth'
    }

    yield { references: [edge, ...path.toReversed()], reason }
  }
}

/**
 * Walk incoming references back to roots, preserving separate occurrences and branches.
 * @param graph - Bidirectional index from createReferenceGraph.
 * @param file - Target path relative to the build directory.
 * @param options - Positive integer bounds for path count and depth.
 * @returns Source-to-target paths including the stopping reason for each path.
 * @example
 * ```typescript
 * import { createReferenceGraph, findReferenceChains } from '@mp-doctor/rule-sdk'
 * const graph = createReferenceGraph([{ from: 'app.js', to: 'lib.js', kind: 'import', offset: 0 }])
 * findReferenceChains(graph, 'lib.js').chains[0]?.reason // 'root'
 * ```
 */
export function findReferenceChains(
  graph: ReferenceGraph,
  file: string,
  { limit = 50, maxDepth = 100 }: ReferenceChainOptions = {},
): ReferenceChainResult {
  if (
    ![limit, maxDepth].every(value => Number.isSafeInteger(value) && value > 0)
  ) {
    throw new Error('Reference chain limits must be positive integers')
  }

  const result: ReferenceChainResult = { file, chains: [], truncated: false }

  for (const chain of walk(graph, file, maxDepth)) {
    if (result.chains.length === limit) {
      result.truncated = true
      break
    }

    result.truncated ||= chain.reason === 'depth'
    result.chains.push(chain)
  }

  return result
}
