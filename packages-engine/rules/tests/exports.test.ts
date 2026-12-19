import { expect, it, vi } from 'vitest'
import { parse } from 'yuku'
import { createExportIndex, exportIndex } from '../src/javascript/exports'

it('bounds duplicate source lookups without discarding the export names for resolved paths', () => {
  const sources = new Map([
    ['a.js', 'exports.at=f'.padEnd(40_000)],
    ['b.js', 'exports.xx=f'.padEnd(40_000)],
    ['c.js', 'exports.at=f'.padEnd(40_000)],
    ['d.js', 'exports.at=f'.padEnd(70_000)],
    ['e.js', 'exports.at=f'.padEnd(70_000)],
  ])
  const read = (file: string) => sources.get(file)!
  const load = vi.fn<(file: string) => ReturnType<typeof parse>>(file =>
    parse(read(file)),
  )
  const { hasExport } = createExportIndex(load, read)

  expect(hasExport('a.js', 'at')).toBe(true)
  expect(hasExport('b.js', 'at')).toBe(false)
  expect(hasExport('c.js', 'at')).toBe(true)
  expect(hasExport('d.js', 'at')).toBe(true)
  expect(hasExport('e.js', 'at')).toBe(true)
  expect(hasExport('a.js', 'xx')).toBe(false)
  expect(hasExport('b.js', 'xx')).toBe(true)
  expect(load.mock.calls.flat()).toStrictEqual([...sources.keys()])
})

it('limits names for recorded and preloaded modules while standalone queries keep all exports', () => {
  const code =
    'exports.other = f; exports.at = f, Object.defineProperty(exports, "extra", {});'
  const load = () => parse(code)
  const index = createExportIndex(load, undefined, new Set(['at']))

  index.record('visited.js', load())

  for (const name of ['visited.js', 'dependency.js']) {
    expect(index.hasExport(name, 'at')).toBe(true)
    expect(index.hasExport(name, 'other')).toBe(false)
    expect(index.hasExport(name, 'extra')).toBe(false)
  }

  const hasExport = exportIndex(() => code)

  expect(hasExport('dependency.js', 'other')).toBe(true)
  expect(hasExport('dependency.js', 'extra')).toBe(true)
})
