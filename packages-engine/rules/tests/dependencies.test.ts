import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

it('tracks reachable page siblings, component templates, scripts and dynamic media prefixes', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const scan = () =>
    rebuild({ outDir, extends: [], rules: { 'mp/unused-asset': 'warn' } })

  file('app.json', '{"pages":["pages/home"]}')
  file('pages/home.js', "require('../lib')")
  file('lib.js', 'const icon = "/icon.png?v=2"')
  file('pages/home.json', '{"usingComponents":{"card":"/ui/card"}}')
  file('pages/home.wxss', 'a{background:url(../bg.png)}')
  file('pages/home.wxml', '<card/><image src="/flags/{{locale}}.png"/>')
  file('ui/card.js', 'Component({})')
  file('ui/card.wxml', '<image src="../card.png"/>')
  file('unreachable.wxml', '<image src="old.png"/>')

  for (const path of [
    'old.png',
    'icon.png',
    'card.png',
    'bg.png',
    'flags/en.png',
    'app.js.map',
    'build.bin',
  ]) {
    file(path, 'x')
  }

  const initial = scan()

  expect(initial.references).toBeUndefined()
  expect(initial.findings).toMatchObject([
    {
      rule: 'mp/unused-asset',
      file: 'old.png',
      line: 1,
      column: 1,
      confidence: 'medium',
    },
  ])
  expect(scan()).toStrictEqual(initial)
  file('lib.js', 'const icon = "/old.png"')
  expect(scan().findings).toMatchObject([{ file: 'icon.png' }])
})

it('deduplicates repeated imports and locates every edge of a cycle on rebuild', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const scan = () =>
    rebuild({
      outDir,
      extends: [],
      rules: { 'mp/circular-dependency': 'warn' },
    }).findings

  file('a.js', "\nrequire('./b'); require('./b')")
  file('b.js', "  require('./a'); require('./a')")
  file('c.js', "require('./c')")
  expect(scan()).toMatchObject([
    {
      rule: 'mp/circular-dependency',
      file: 'a.js',
      line: 2,
      column: 1,
      feature: 'a.js -> b.js -> a.js',
      relatedLocations: [{ file: 'b.js', line: 1, column: 3 }],
    },
    {
      rule: 'mp/circular-dependency',
      file: 'c.js',
      line: 1,
      column: 1,
      feature: 'c.js -> c.js',
    },
  ])
  file('b.js', 'module.exports = {}')
  file('c.js', "require('./b')")
  expect(scan()).toStrictEqual([])
})

it('detects registration cycles between component manifests', () => {
  const { file, outDir } = createProject()

  file('a.js', 'Component({})')
  file('b.js', 'Component({})')
  file('a.json', '{"usingComponents":{"b":"./b"}}')
  file('b.json', '{"usingComponents":{"a":"./a"}}')
  expect(
    analyze({
      outDir,
      extends: [],
      rules: { 'mp/circular-dependency': 'warn' },
    }).findings,
  ).toMatchObject([
    {
      rule: 'mp/circular-dependency',
      file: 'a.json',
      line: 1,
      column: 25,
      relatedLocations: [{ file: 'b.json', line: 1, column: 25 }],
    },
  ])
})

it('groups identical scoped installations by owner and checks versions and all emitted files', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const scan = () =>
    rebuild({
      outDir,
      extends: [],
      rules: { 'mp/duplicate-dependency': 'warn' },
    }).findings

  file(
    'app.json',
    '{"subPackages":[{"root":"a","pages":[]},{"root":"b","pages":[]}]}',
  )

  for (const root of [
    'a/node_modules',
    'a/vendor/node_modules',
    'b/miniprogram_npm',
  ]) {
    file(`${root}/@team/lib/index.js`, 'f()')
    file(`${root}/@team/lib/package.json`, '{"version":"1.0.0"}')
    file(`${root}/@team/lib/icon.png`, 'x')
  }

  file('b/miniprogram_npm/@team/lib/index.js.map', '{}')
  expect(scan()).toMatchObject([
    {
      rule: 'mp/duplicate-dependency',
      feature: '@team/lib',
      file: 'a/node_modules/@team/lib/icon.png',
      line: 1,
      column: 1,
      relatedLocations: [{ file: 'b/miniprogram_npm/@team/lib/icon.png' }],
    },
  ])
  file('b/miniprogram_npm/@team/lib/package.json', '{"version":"2.0.0"}')
  expect(scan()).toStrictEqual([])
  file('b/miniprogram_npm/@team/lib/package.json', '{"version":"1.0.0"}')
  file('b/miniprogram_npm/@team/lib/icon.png', 'y')
  expect(scan()).toStrictEqual([])
})
