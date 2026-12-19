import { scriptAst as parse } from '@mp-doctor/rule-sdk/runtime'
import { javascript, requiredModules } from '@mp-doctor/rules'
import type { MatchEmitter } from '@mp-doctor/types'
import { expect, it, vi } from 'vitest'

const context = {
  host: undefined,
  needed: requiredModules({}),
  hasExport: () => false,
}

it('reuses the semantic model and original nodes across retries after a failed visitor', () => {
  const code = 'switch (Intl.x) { case 1: let Intl; Intl.x }'
  const ast = parse(code)
  const reanalyze = vi.spyOn(ast, 'reanalyze')
  const original = ast.program
  const failure = new Error('Collector failed')
  const collect = () => {
    throw failure
  }

  expect(() => javascript(ast, collect, vi.fn(), context)).toThrow(failure)
  const retry = vi.fn<MatchEmitter>()

  javascript(ast, retry, vi.fn(), context)
  expect(retry).toHaveBeenCalledExactlyOnceWith(
    'js/no-intl',
    code.indexOf('Intl'),
    expect.anything(),
  )
  expect(ast.program).toBe(original)
  expect(reanalyze).toHaveBeenCalledTimes(1)
})

it('skips analysis for repeated globals, static methods, probes and unbound receivers', () => {
  const ast = parse(
    'typeof Intl;Intl.x;Intl.y;Object.hasOwn(x, key);items.at(0);new URL(path)',
  )
  const reanalyze = vi.spyOn(ast, 'reanalyze')
  const collect = vi.fn<MatchEmitter>()

  javascript(ast, collect, vi.fn(), context)
  expect(collect.mock.calls.map(([id]) => id)).toStrictEqual([
    'js/no-intl',
    'js/no-intl',
    'js/no-intl',
    'js/object-has-own',
    'js/array-at',
    'js/url',
  ])
  expect(reanalyze).not.toHaveBeenCalled()
})

it('checks decoded declarations before treating a unique spelling as global', () => {
  const code = String.raw`function local(\u0049ntl) { Intl.x } Object.hasOwn(x, key)`
  const ast = parse(code)
  const reanalyze = vi.spyOn(ast, 'reanalyze')
  const collect = vi.fn<MatchEmitter>()

  javascript(ast, collect, vi.fn(), context)
  expect(collect).toHaveBeenCalledExactlyOnceWith(
    'js/object-has-own',
    code.indexOf('hasOwn'),
    expect.anything(),
  )
  expect(reanalyze).not.toHaveBeenCalled()
})

it('keeps parent bindings and visits expressions after sparse array entries', () => {
  const code = 'function local({ Intl }) { Intl.x }\n[, Intl.x]'
  const collect = vi.fn<MatchEmitter>()

  javascript(parse(code), collect, vi.fn(), context)
  expect(collect).toHaveBeenCalledExactlyOnceWith(
    'js/no-intl',
    code.lastIndexOf('Intl'),
    expect.anything(),
  )
})

it('keeps adjacent module guards among unrelated statements', () => {
  const code = [
    'exports.x = 0;'.repeat(80),
    'if (!Array.prototype.at) throw Error()',
    ';[1].at(0)',
    'if (!Array.prototype.at) throw Error()',
    'work();',
    '[2].at(0)',
  ].join('\n')
  const ast = parse(code)
  const original = ast.program.body.slice()
  const collect = vi.fn<MatchEmitter>()

  javascript(ast, collect, vi.fn(), context)

  expect(collect.mock.calls).toMatchObject([
    ['js/array-at', code.indexOf('at(0)'), { guarded: true, phase: 'module' }],
    [
      'js/array-at',
      code.lastIndexOf('at(0)'),
      { guarded: false, phase: 'module' },
    ],
  ])
  expect(ast.program.body).toStrictEqual(original)
})

it('resolves direct module receivers without crawling scopes and keeps page diagnostics', () => {
  const code =
    "const lib=require('./dep');Page({onLoad(){lib.at(0);[1].at(0)}})"
  const ast = parse(code)
  const collect = vi.fn<MatchEmitter>()
  const reanalyze = vi.spyOn(ast, 'reanalyze')
  const hasExport = vi.fn<(name: string, key: string) => boolean>(() => true)

  javascript(ast, collect, vi.fn(), { ...context, hasExport })
  expect(reanalyze).not.toHaveBeenCalled()
  expect(hasExport).toHaveBeenCalledExactlyOnceWith('./dep', 'at')
  expect(collect.mock.calls).toMatchObject([
    ['js/array-at', code.lastIndexOf('at(0)'), { phase: 'page-load' }],
  ])
})

it.each([
  ["function run(lib){lib.at(0)};const lib=require('./lib');lib.at(1)", 0],
  ["const lib=require('./lib');function run({lib}){lib.at(0)};lib.at(1)", 0],
  ["const lib=require('./lib');lib.at(0);lib=[]", 1],
  ["const lib=require('./lib');lib.at(0);function require(){}", 0],
  ["function run(){const lib=require('./lib');lib.at(1)};lib.at(0)", 1],
  [
    "const arguments=require('./lib');function run(){arguments.at(0)};arguments.at(1)",
    1,
  ],
  ["const lib=require('./lib');{lib.at(0);let lib};lib.at(1)", 0],
  [
    "const lib=require('./lib');function f(){lib.at(0);if(x){var lib}};lib.at(1)",
    0,
  ],
  ["const lib=require('./lib');try{}catch(lib){lib.at(0)}lib.at(1)", 0],
  ["const lib=require('./lib');lib.at(0);({lib}=obj)", 1],
  ["const lib=require('./lib');lib.at(0);for(lib of values){}", 1],
  ["const lib=require('./lib');lib.at(0);lib++", 1],
  [String.raw`const lib=require('./dep');function f(\u006cib){lib.at(0)}`, 0],
  [
    String.raw`const lib=require('./dep');lib.at(0);function \u0072equire(){}`,
    0,
  ],
] as const)(
  'resolves module receivers and checks fallback counts in %s',
  (code, count) => {
    const collect = vi.fn<MatchEmitter>()
    const ast = parse(code)
    const reanalyze = vi.spyOn(ast, 'reanalyze')

    javascript(ast, collect, vi.fn(), {
      ...context,
      hasExport: () => true,
    })
    expect(reanalyze).toHaveBeenCalledTimes(count)
    expect(collect).toHaveBeenCalledExactlyOnceWith(
      'js/array-at',
      code.indexOf('at(0)'),
      expect.anything(),
    )
  },
)

it('ignores destructuring writes but keeps computed keys, defaults, updates and loop variables', () => {
  const code = [
    '({window, [URL]:document, Intl=BigInt, ...TextEncoder}=obj);',
    '[window,document=WeakRef,...Intl]=array;',
    'window++;document += x;',
    'for (document of values) {}',
    'for (Intl in values) {}',
  ].join('\n')
  const collect = vi.fn<MatchEmitter>()
  const ast = parse(code)
  const reanalyze = vi.spyOn(ast, 'reanalyze')

  javascript(ast, collect, vi.fn(), context)
  expect(collect.mock.calls.map(([id, offset]) => [id, offset])).toStrictEqual([
    ['js/url', code.indexOf('URL')],
    ['js/no-bigint', code.indexOf('BigInt')],
    ['js/weak-ref', code.indexOf('WeakRef')],
    ['js/window', code.indexOf('window++')],
    ['js/document', code.indexOf('document of')],
    ['js/no-intl', code.indexOf('Intl in')],
  ])
  expect(reanalyze).toHaveBeenCalledTimes(1)
})

it.each([
  'function f(Intl) { return () => Intl.x }',
  'function f({value: Intl = api}) { Intl.x }',
  'function f([, ...Intl]) { Intl.x }',
  'function f() { Intl.x; if (ok) { var Intl } }',
  'function f() { Intl.x; function Intl() {} }',
  'function f() { { Intl.x; const Intl = api } }',
  'try { run() } catch ({Intl}) { Intl.x }',
  'for (let Intl of values) { Intl.x }',
  'const f = function Intl() { Intl.x }',
  'const C = class Intl { static { Intl.x } }',
  'class C { static { if (ok) { var Intl } Intl.x } }',
])('confines the shadowed name to its lexical scope in %s', body => {
  const code = `Intl.x; ${body}; Intl.x`
  const ast = parse(code)
  const reanalyze = vi.spyOn(ast, 'reanalyze')
  const collect = vi.fn<MatchEmitter>()

  javascript(ast, collect, vi.fn(), context)
  const usages = collect.mock.calls.filter(([id]) => id === 'js/no-intl')

  expect(usages.map(([id, offset]) => [id, offset])).toStrictEqual([
    ['js/no-intl', 0],
    ['js/no-intl', code.lastIndexOf('Intl')],
  ])
  expect(reanalyze).not.toHaveBeenCalled()
})

it('keeps function body declarations out of parameter default expressions', () => {
  const code = 'function f(a = () => Intl.x) { var Intl; Intl.x }'
  const ast = parse(code)
  const reanalyze = vi.spyOn(ast, 'reanalyze')
  const collect = vi.fn<MatchEmitter>()

  javascript(ast, collect, vi.fn(), context)
  expect(collect).toHaveBeenCalledExactlyOnceWith(
    'js/no-intl',
    code.indexOf('Intl'),
    expect.anything(),
  )
  expect(reanalyze).not.toHaveBeenCalled()
})

it('resolves block functions according to strict mode with the semantic model', () => {
  const code = '"use strict"; {function Intl() {} Intl.x} Intl.x'
  const ast = parse(code)
  const reanalyze = vi.spyOn(ast, 'reanalyze')
  const collect = vi.fn<MatchEmitter>()

  javascript(ast, collect, vi.fn(), context)
  expect(collect).toHaveBeenCalledExactlyOnceWith(
    'js/no-intl',
    code.lastIndexOf('Intl'),
    expect.anything(),
  )
  expect(reanalyze).toHaveBeenCalledTimes(1)
})

it('ignores unused parameters and detects globals in concise arrow bodies', () => {
  const code =
    'function f(Intl){}; const get = () => window; const g = document => document'
  const ast = parse(code)
  const reanalyze = vi.spyOn(ast, 'reanalyze')
  const collect = vi.fn<MatchEmitter>()

  javascript(ast, collect, vi.fn(), context)
  expect(collect).toHaveBeenCalledExactlyOnceWith(
    'js/window',
    code.indexOf('window'),
    expect.anything(),
  )
  expect(reanalyze).not.toHaveBeenCalled()
})
