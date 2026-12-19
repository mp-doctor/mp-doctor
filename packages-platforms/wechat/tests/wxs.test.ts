import { expect, it } from 'vitest'
import { analyze, createProject, wechat } from '#testing'

it('checks WXS bindings and expressions without treating comments, strings or JS as WXS', () => {
  const { file, outDir } = createProject()

  file('a.js', 'const fn = (x) => x')
  file(
    'b.wxs',
    [
      '// let x = 1',
      'var text = "const fn = x => x";',
      'const fn = x => x;',
      'let { key } = value;',
      'module.exports = { fn, key: key }',
    ].join('\n'),
  )
  expect(analyze({ outDir }).findings).toMatchObject([
    {
      rule: 'wechat/wxs-syntax',
      file: 'b.wxs',
      line: 3,
      column: 1,
      feature: 'const declaration',
      severity: 'error',
    },
    {
      rule: 'wechat/wxs-syntax',
      line: 3,
      column: 12,
      feature: 'Arrow function',
    },
    {
      rule: 'wechat/wxs-syntax',
      line: 4,
      column: 1,
      feature: 'let declaration',
    },
    {
      rule: 'wechat/wxs-syntax',
      line: 4,
      column: 5,
      feature: 'Object destructuring',
    },
    {
      rule: 'wechat/wxs-syntax',
      line: 5,
      column: 20,
      feature: 'Shorthand property',
    },
  ])
  file(
    'b.wxs',
    'var fn = function (x) { return x }; module.exports = { fn: fn }',
  )
  expect(analyze({ outDir }).findings).toStrictEqual([])
})

it('maps multiple embedded modules to WXML and ignores external, commented and shadowed bodies', () => {
  const { file, outDir } = createProject()

  file(
    'page.wxml',
    [
      '<!-- <wxs module="ignored">const x=1</wxs> -->',
      '<wxs module="a">',
      '  var text = "<image src=\'missing.png\'/>";',
      '  var min = a<b ? a : b;',
      '  let id = 1;',
      '</wxs>',
      '<wxs src="lib.wxs" module="b"/>',
      '<wxs module="c">const x = 1</wxs>',
      '<image src="real.png"/>',
    ].join('\n'),
  )
  file('lib.wxs', 'module.exports = 1')
  file('other.json', '{"usingComponents":{"wxs":"plugin://custom/wxs"}}')
  file('other.wxml', '<wxs>const x = 1</wxs>')
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'wechat/wxs-syntax', file: 'page.wxml', line: 5, column: 3 },
    { rule: 'wechat/wxs-syntax', file: 'page.wxml', line: 8, column: 17 },
    { rule: 'wechat/missing-reference', line: 9, column: 1 },
  ])
  expect(
    analyze({ outDir, rules: { 'wechat/wxs-syntax': 'off' } }).findings,
  ).toMatchObject([{ rule: 'wechat/missing-reference', line: 9 }])
})

it('supports isolated aliases and preserves inline parse error locations', () => {
  const { file, outDir } = createProject()

  file('a.wxml', '<wxs module="a">\n  var = 1;\n</wxs>')
  file('b.wxml', '<wxs module="b">\n  var x = `test`\n</wxs>')
  file('lib.wxs', 'export default 1')
  expect(
    analyze({
      outDir,
      extends: [],
      plugins: {
        team: { rules: { syntax: wechat.rules['wechat/wxs-syntax'] } },
      },
      rules: { 'team/syntax': 'warn', 'parse/error': 'error' },
    }).findings,
  ).toMatchObject([
    { rule: 'parse/error', file: 'a.wxml', line: 2, column: 7 },
    { rule: 'team/syntax', file: 'b.wxml', line: 2, column: 11 },
    { rule: 'team/syntax', file: 'lib.wxs', line: 1, column: 1 },
  ])
})

it('distinguishes WXS date and regular expression factories from JavaScript syntax', () => {
  const { file, outDir } = createProject()

  file('format.wxs', 'var today = new Date();\nvar pattern = /abc/;')
  expect(analyze({ outDir }).findings).toMatchObject([
    {
      rule: 'wechat/wxs-syntax',
      feature: 'new expression',
      line: 1,
      column: 13,
    },
    {
      rule: 'wechat/wxs-syntax',
      feature: 'Regular expression literal',
      line: 2,
      column: 15,
    },
  ])
  file('format.wxs', "var today = getDate();\nvar pattern = getRegExp('abc');")
  expect(analyze({ outDir }).findings).toStrictEqual([])
})
