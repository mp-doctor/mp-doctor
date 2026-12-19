import type { MatchEmitter } from '@mp-doctor/types'
import { expect, it, vi } from 'vitest'
import { scriptCache } from '../src/runtime/scripts'

function script(filename: string, code: string) {
  return {
    filename,
    code,
    kind: 'script' as const,
    package: '',
    size: code.length,
  }
}

it('retains only a repeated small tree and keeps dependency trees private', () => {
  const code = 'exports.at = f'
  const cache = scriptCache(() => code)
  const emit = vi.fn<MatchEmitter>()
  const parse = (name: string, text = code) =>
    cache.parse(script(name, text), emit, true)?.ast
  const first = parse('a.js')
  const second = parse('b.js')

  expect(second).toBeDefined()
  expect(second).not.toBe(first)
  expect(parse('c.js')).toBe(second)
  const dependency = cache.parseScript('d.js')

  expect(dependency).not.toBe(second)
  expect(parse('d.js')).toBe(dependency)
  expect(parse('e.js')).not.toBe(dependency)
  const large = code.padEnd(20_000)

  parse('f.js', large)
  expect(parse('g.js', large)).not.toBe(parse('h.js', large))
  expect(parse('i.js')).not.toBe(second)
  expect(emit).not.toHaveBeenCalled()
})

it('limits the total length of pending scripts and releases capacity after a visit', () => {
  const code = 'exports.at = f'.padEnd(150_000)
  const cache = scriptCache(() => code)
  const emit = vi.fn<MatchEmitter>()
  const first = cache.parseScript('a.js')
  const second = cache.parseScript('b.js')

  expect(first).toBeDefined()
  expect(second).toBeDefined()
  expect(cache.parseScript('a.js')).toBe(first)
  expect(cache.parse(script('b.js', code), emit)?.ast).not.toBe(second)
  expect(cache.parse(script('a.js', code), emit)?.ast).toBe(first)
  const third = cache.parseScript('c.js')

  expect(cache.parse(script('c.js', code), emit)?.ast).toBe(third)
  expect(emit).not.toHaveBeenCalled()
})

it('bounds pending entries for empty dependencies and defers uncached syntax failures', () => {
  const read = vi.fn<() => string>().mockReturnValue('')
  const cache = scriptCache(read)
  const emit = vi.fn<MatchEmitter>()

  for (let i = 0; i < 128; i++) {
    cache.parseScript(`dep-${i}.js`)
  }

  const extra = cache.parseScript('extra.js')

  expect(extra).toBeDefined()
  expect(cache.parse(script('extra.js', ''), emit)?.ast).not.toBe(extra)
  read.mockReturnValue('(')
  expect(cache.parseScript('bad.js')).toBeUndefined()
  expect(cache.parse(script('bad.js', '('), emit)).toBeUndefined()
  expect(emit).toHaveBeenCalledExactlyOnceWith(
    'parse/error',
    1,
    expect.any(Object),
  )
})

it('limits pending nodes across short dense scripts and frees them after consumption', () => {
  const code = 'a;'.repeat(600)
  const large = 'a;'.repeat(1100)
  const read = vi
    .fn<() => string>()
    .mockReturnValueOnce(large)
    .mockReturnValue(code)
  const cache = scriptCache(read)
  const emit = vi.fn<MatchEmitter>()
  const oversized = cache.parseScript('large.js')
  const first = cache.parseScript('first.js')
  const second = cache.parseScript('second.js')

  expect(oversized).toBeDefined()
  expect(cache.parse(script('large.js', large), emit)?.ast).not.toBe(oversized)
  expect(cache.parse(script('second.js', code), emit)?.ast).not.toBe(second)
  expect(cache.parse(script('first.js', code), emit)?.ast).toBe(first)
  const third = cache.parseScript('third.js')

  expect(cache.parse(script('third.js', code), emit)?.ast).toBe(third)
  expect(emit).not.toHaveBeenCalled()
})

it.each([
  ['const = 0', 6, 'Unexpected token'],
  ['exports.at=(', 12, 'Unexpected token'],
  ['function test(){', 16, 'Unexpected token'],
  ['const a=1;const a=2', 16, "Identifier 'a' has already been declared."],
  ['const x= /* note */ "abc', 20, 'Unterminated string constant.'],
  ['export const x="abc', 15, 'Unterminated string constant.'],
  [
    'class A { fn(a=1) { "use strict" } }',
    12,
    "Illegal 'use strict' directive in function with non-simple parameter list.",
  ],
] as const)(
  'preserves the diagnostic fingerprint and offset for %s',
  (code, offset, message) => {
    const cache = scriptCache(() => code)
    const emit = vi.fn<MatchEmitter>()

    expect(cache.parseScript('bad.js')).toBeUndefined()
    expect(cache.parse(script('bad.js', code), emit)).toBeUndefined()
    expect(emit).toHaveBeenCalledExactlyOnceWith('parse/error', offset, {
      feature: `SyntaxError: ${message} (1:${offset})`,
    })
  },
)

it.each([
  ['return 1', 'commonjs'],
  ['import "dep"; export const a = 1', 'module'],
  ['await load()', 'module'],
] as const)('parses %s without building a semantic model', (code, type) => {
  const ast = scriptCache(() => code).parseScript('app.js')

  expect(ast?.sourceType).toBe(type)
  expect(() => ast?.bindings).toThrow(/reanalyze/)
})
