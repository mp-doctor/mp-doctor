import { createReferenceGraph, findReferenceChains } from '@mp-doctor/rule-sdk'
import type { Reference } from '@mp-doctor/rule-sdk'
import { expect, it } from 'vitest'

function edge(from: string, to: string, offset = 0): Reference {
  return {
    from,
    to,
    offset,
    kind: 'import',
  }
}

it('keeps repeated edges and shared ancestors in separate source-to-target chains', () => {
  const graph = createReferenceGraph([
    edge('entry', 'a'),
    edge('entry', 'b'),
    edge('a', 'lib'),
    edge('b', 'lib'),
    edge('b', 'lib', 9),
  ])
  const { chains, truncated } = findReferenceChains(graph, 'lib', {
    limit: 3,
    maxDepth: 2,
  })

  expect(chains).toStrictEqual([
    { reason: 'root', references: [edge('entry', 'a'), edge('a', 'lib')] },
    { reason: 'root', references: [edge('entry', 'b'), edge('b', 'lib')] },
    { reason: 'root', references: [edge('entry', 'b'), edge('b', 'lib', 9)] },
  ])
  expect(truncated).toBe(false)
  expect(findReferenceChains(graph, 'entry').chains).toStrictEqual([])
  expect(findReferenceChains(graph, 'lib', { limit: 2 })).toStrictEqual({
    file: 'lib',
    chains: chains.slice(0, 2),
    truncated: true,
  })
  expect(
    findReferenceChains(graph, 'lib', { maxDepth: 1, limit: 1 }),
  ).toStrictEqual({
    file: 'lib',
    truncated: true,
    chains: [{ reason: 'depth', references: [edge('a', 'lib')] }],
  })
})

it('closes cycles locally without hiding other referrers or overflowing the call stack', () => {
  const graph = createReferenceGraph([
    edge('a', 'b'),
    edge('b', 'a'),
    edge('a', 'a'),
    edge('root', 'b'),
  ])

  expect(findReferenceChains(graph, 'a')).toStrictEqual({
    file: 'a',
    truncated: false,
    chains: [
      { reason: 'cycle', references: [edge('a', 'b'), edge('b', 'a')] },
      { reason: 'root', references: [edge('root', 'b'), edge('b', 'a')] },
      { reason: 'cycle', references: [edge('a', 'a')] },
    ],
  })
  const long = createReferenceGraph(
    Array.from({ length: 12000 }, (_, i) => edge(String(i), String(i + 1))),
  )

  expect(
    findReferenceChains(long, '12000', { maxDepth: 12000 }).chains[0]
      ?.references,
  ).toHaveLength(12000)
  expect(() => findReferenceChains(graph, 'a', { maxDepth: 0 })).toThrow(
    'positive integers',
  )
  expect(() => findReferenceChains(graph, 'a', { limit: 1.5 })).toThrow(
    'positive integers',
  )
})
