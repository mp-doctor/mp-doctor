import type { Reference, ReferenceGraph } from '@mp-doctor/types'

/**
 * Index resolved references in both directions without losing repeated occurrences.
 * @param references - Ordered dependency occurrences from a scan or a saved JSON report.
 * @returns Source and target lookups keyed by build-relative file path.
 * @example
 * ```typescript
 * import { createReferenceGraph } from '@mp-doctor/rule-sdk'
 * const graph = createReferenceGraph([{ from: 'app.js', to: 'lib.js', kind: 'require', offset: 0 }])
 * graph.incoming.get('lib.js')?.[0]?.from // 'app.js'
 * ```
 */
export function createReferenceGraph(
  references: readonly Reference[],
): ReferenceGraph {
  return {
    outgoing: Map.groupBy(references, item => item.from),
    incoming: Map.groupBy(references, item => item.to),
  }
}
