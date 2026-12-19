import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

it('keeps page, component, tab, npm and configured runtime entries while finding orphan scripts', () => {
  const { outDir, file } = createProject()

  file('app.json', '{"pages":["index"],"usingComponents":{"badge":"/badge"}}')

  for (const path of [
    'app',
    'index',
    'badge',
    'custom-tab-bar/index',
    'node_modules/demo/index',
    'worker',
    'old',
  ]) {
    file(`${path}.js`, 'run()')
  }

  file('index.wxml', '<badge/>')
  file('badge.json', '{"component":true}')
  file('badge.wxml', '<view/>')
  const scan = () =>
    analyze({
      outDir,
      extends: [],
      rules: { 'mp/unused-script': ['warn', { entries: 'worker.js' }] },
    })

  expect(scan().findings).toMatchObject([
    { file: 'old.js', rule: 'mp/unused-script', line: 1, column: 1 },
  ])
  file('index.js', "import('./old')")
  expect(scan().findings).toStrictEqual([])
})

it('uses shortest import distance across cycles and updates when a shortcut appears', () => {
  const { outDir, file } = createProject()
  const scan = core.createIncrementalAnalyzer(wechat)
  const check = () =>
    scan({
      outDir,
      extends: [],
      rules: { 'mp/deep-dependency': ['warn', { maxDepth: 1 }] },
    })

  file('app.js', "require('./a')")
  file('a.js', "require('./app')\n  require('./b')")
  file('b.js', "require('./a')")
  expect(check().findings).toMatchObject([
    {
      rule: 'mp/deep-dependency',
      file: 'a.js',
      line: 2,
      column: 3,
      feature: 'app.js -> a.js -> b.js',
      relatedLocations: [{ file: 'app.js', line: 1, column: 1 }],
    },
  ])
  file('app.js', "require('./a');require('./b')")
  expect(check().findings).toStrictEqual([])
})

it('groups bytes per installed tree and skips nested dependencies and source maps', () => {
  const { file, outDir } = createProject()

  file('node_modules/@pkg/a/index.js', 'run()')
  file('node_modules/@pkg/a/data.png', '1234')
  file('node_modules/@pkg/a/node_modules/other/index.js', 'test()')
  file('node_modules/@pkg/a/index.js.map', 'ignored')
  const scan = (maxBytes: number) =>
    analyze({
      outDir,
      extends: [],
      rules: { 'mp/large-dependency': ['warn', { maxBytes }] },
    })

  expect(scan(8).findings).toMatchObject([
    {
      rule: 'mp/large-dependency',
      file: 'node_modules/@pkg/a/data.png',
      line: 1,
      column: 1,
      feature: '@pkg/a: 9 B > 8 B',
    },
  ])
  expect(scan(9).findings).toStrictEqual([])
})

it('discards move suggestions for dependencies shared by multiple owners', () => {
  const { file, outDir } = createProject()
  const scan = () =>
    analyze({
      outDir,
      extends: [],
      rules: { 'mp/main-package-dependency': 'warn' },
    })

  file(
    'app.json',
    '{"subPackages":[{"root":"a","pages":[]},{"root":"b","pages":[]}]}',
  )
  file('node_modules/lib/index.js', "require('./helper')")
  file('node_modules/lib/helper.js', 'run()')
  file('a/page.js', "require('../node_modules/lib/index')")
  expect(scan().findings).toMatchObject([
    {
      file: 'node_modules/lib/helper.js',
      rule: 'mp/main-package-dependency',
      line: 1,
      column: 1,
      relatedLocations: [{ file: 'a/page.js', line: 1, column: 1 }],
    },
  ])
  file('b/page.js', "require('../node_modules/lib/helper')")
  expect(scan().findings).toStrictEqual([])
  file('b/page.js', '')
  file('app.js', "require('./node_modules/lib/index')")
  expect(scan().findings).toStrictEqual([])
})

it('checks local map directives and structural defects without duplicating parse errors', () => {
  const { outDir, file } = createProject()
  const map = '{"version":3,"sources":["file.ts"],"mappings":"AAAA"}'

  file('app.js', 'App({})\n//# sourceMappingURL=maps/entry.map')
  file('maps/entry.map', map)
  file('inline.js', '//# sourceMappingURL=data:application/json;base64,e30=')
  file('remote.js', '//# sourceMappingURL=https://example.test/a.map')
  file('old.map', map)
  file('bad.js', 'run()')
  file('bad.js.map', '{')
  file('invalid.js', 'run()')
  file('invalid.js.map', '{"version":2,"sources":[],"mappings":""}')
  file('style.wxss', 'a{}\n/*# sourceMappingURL=theme.map */')
  const options = {
    outDir,
    rules: { 'mp/invalid-source-map': 'warn' } as const,
  }

  expect(analyze(options).findings).toMatchObject([
    { rule: 'parse/error', file: 'bad.js', line: 1, column: 1 },
    { rule: 'parse/error', file: 'inline.js', line: 1, column: 1 },
    { rule: 'mp/invalid-source-map', file: 'style.wxss', line: 2, column: 22 },
    {
      rule: 'mp/invalid-source-map',
      file: 'invalid.js.map',
      line: 1,
      column: 1,
    },
    { rule: 'mp/invalid-source-map', file: 'old.map', line: 1, column: 1 },
  ])
  file('inline.js', 'App({})')
  file('bad.js.map', map)
  file('invalid.js.map', map)
  file('style.wxss', 'a{}')
  file('old', '')
  expect(analyze(options).findings).toStrictEqual([])
})

it('keeps all seven checks opt-in and honors duplicate size cutoffs', () => {
  const { outDir, file } = createProject()

  file('a.wxss', 'a{}')
  file('b.wxss', 'a{}')
  file('a.wxml', '<view/>')
  file('b.wxml', '<view/>')
  file('extra.js', 'run()')
  expect(analyze({ outDir }).findings).toStrictEqual([])
  expect(
    analyze({
      outDir,
      extends: [],
      rules: {
        'mp/duplicate-style': ['warn', { minBytes: 4 }],
        'mp/duplicate-template': ['warn', { minBytes: 8 }],
      },
    }).findings,
  ).toStrictEqual([])
})

it('rejects truncated mapping segments and ignores directive text in string literals', () => {
  const { file, outDir } = createProject()

  file('app.js', 'const example = "//# sourceMappingURL=missing.map"')
  file('app.js.map', '{"version":3,"sources":["a.ts"],"mappings":";AAAgB,A;;"}')

  for (const [index, mappings] of [
    'g',
    'AA',
    'AAA',
    'AAAAAA',
    'AAAA,',
  ].entries()) {
    file(
      `bad${index}.map`,
      JSON.stringify({ version: 3, sources: ['a.ts'], mappings }),
    )
  }

  expect(
    analyze({
      outDir,
      extends: [],
      rules: { 'mp/invalid-source-map': ['warn', { checkOrphans: false }] },
    }).findings,
  ).toMatchObject(
    Array.from({ length: 5 }, (_, index) => ({
      rule: 'mp/invalid-source-map',
      file: `bad${index}.map`,
      line: 1,
      column: 1,
    })),
  )
})
