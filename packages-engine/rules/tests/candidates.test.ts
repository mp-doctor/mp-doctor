import { expect, it } from 'vitest'
import { core, createProject, wechat } from '#testing'
import { needsScriptWalk } from '../src/javascript/candidates'
import { PROTOTYPE_KEYS, RULE_ID_BY_API } from '../src/javascript/features'

it('excludes plain export assignments but keeps calls to every tracked API', () => {
  expect(needsScriptWalk('exports.at = f;exports.fn = x => x.format()')).toBe(
    false,
  )

  for (const name of RULE_ID_BY_API.keys()) {
    expect(needsScriptWalk(`${name}()`)).toBe(true)
  }

  for (const key of PROTOTYPE_KEYS) {
    expect(needsScriptWalk(`(items.${key})()`)).toBe(true)
    expect(needsScriptWalk(`items['${key}']()`)).toBe(true)
  }
})

it('keeps syntax, escaped names, module links and platform calls in assigned functions', () => {
  for (const expression of [
    'a?.b',
    'a ?? b',
    'a &&= b',
    'a ||= b',
    'a ??= b',
    'class { #x }',
    'class { static {} }',
    '1n',
    '0xFFn',
    '/x/d',
    'RegExp("x")',
    String.raw`\u0049ntl`,
    String.raw`x["\x61t"]()`,
    'require("dep")',
    'import("dep")',
    'new items.at',
    '$api.call()',
  ]) {
    expect(needsScriptWalk(`exports.f = () => (${expression})`, '$api')).toBe(
      true,
    )
  }

  expect(needsScriptWalk('export * from "dep"')).toBe(true)
  expect(needsScriptWalk('import "dep"')).toBe(true)
})

it('preserves export suppression and diagnostic locations across updates to distinct dependencies', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(wechat)
  const options = { outDir }
  const body = 'exports.at = f;\nexports.run = x => x.format();'

  file('a.js', "const x=require('./x'), y=require('./y');\nx.at(0);y.at(0)")
  file('x.js', body)
  file('y.js', `[1].at(0);\n${body}\nexports.g = () => [1].at(0)`)

  const first = scan(options)

  expect(first.findings).toMatchObject([
    { file: 'y.js', rule: 'js/array-at', line: 1, column: 5 },
    { file: 'y.js', rule: 'js/array-at', line: 4, column: 23 },
  ])
  expect(scan(options)).toStrictEqual(first)

  file('x.js', String.raw`exports.run = () => \u0049ntl.x`)
  const changed = scan(options)

  expect(changed).toStrictEqual(core.analyze(wechat, options))
  expect(changed.findings.slice(0, 2)).toMatchObject([
    { file: 'a.js', rule: 'js/array-at', line: 2, column: 3 },
    { file: 'x.js', rule: 'js/no-intl', line: 1, column: 21 },
  ])
})
