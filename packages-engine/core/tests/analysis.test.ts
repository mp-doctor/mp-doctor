import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ReferenceGraph } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

it('indexes resolved occurrences in both directions without enabling diagnostic rules', () => {
  const { outDir, file } = createProject()
  const source =
    "import './lib';require('./lib');import('./lib');export * from './lib'"
  const manifest =
    '{"pages":["home","next"],"entryPagePath":"home","preloadRule":{"home":{"packages":[]}},"tabBar":{"list":[{"pagePath":"home","iconPath":"icon.png"}]}}'

  file('app.json', manifest)
  file(
    'home.js',
    `\uFEFF${source};wx.navigateTo({url:'/next?id=1'});require('./missing');import('external')`,
  )
  file('lib.js', "require('./home')")
  file('next.js', '')
  file(
    'home.json',
    '{"usingComponents":{"card":"/ui/card","ext":"plugin://test"}}',
  )
  file('ui/card.js', '')
  file('home.wxss', '@import "./base.wxss";a{background:url("/icon.png?v=1")}')
  file('base.wxss', '')
  file(
    'home.wxml',
    '<include src="frag.wxml"/><image src="icon.png"/><navigator url="./next"/><image src="{{url}}"/><image src="https://example.org/image"/>',
  )
  file('frag.wxml', '')
  file('icon.png', 'x')

  const options = { outDir, extends: [], exclude: ['lib.js'] }

  expect(analyze(options).references).toBeUndefined()
  const report = analyze({
    ...options,
    reportOptions: { includeReferences: true },
  })
  const { references = [] } = report
  const { incoming, outgoing } = core.createReferenceGraph(references)

  expect(report.findings).toStrictEqual([])
  expect(outgoing.has('lib.js')).toBe(false)
  expect(incoming.get('lib.js')).toStrictEqual(
    ['import', 'require', 'import', 'import'].map((kind, index) => ({
      from: 'home.js',
      to: 'lib.js',
      kind,
      offset: [
        0,
        source.indexOf('require'),
        source.lastIndexOf('import'),
        source.indexOf('export'),
      ][index],
    })),
  )
  expect(incoming.get('next.js')).toMatchObject([
    { from: 'app.json', kind: 'route', offset: manifest.indexOf('"next"') },
    { from: 'home.js', kind: 'route' },
    { from: 'home.wxml', kind: 'route' },
  ])
  expect(outgoing.get('home.json')).toMatchObject([
    { kind: 'component', to: 'ui/card.js' },
  ])
  expect(outgoing.get('home.wxss')).toMatchObject([
    { kind: 'style', to: 'base.wxss' },
    { kind: 'asset', to: 'icon.png' },
  ])
  expect(outgoing.get('home.wxml')).toMatchObject([
    { kind: 'template', to: 'frag.wxml' },
    { kind: 'asset', to: 'icon.png' },
    { kind: 'route', to: 'next.js' },
  ])
  expect(incoming.get('icon.png')).toHaveLength(3)
  expect(incoming.get('home.js')?.map(edge => edge.offset)).toStrictEqual(
    Array.from(manifest.matchAll(/"home"/g), match => match.index),
  )
  expect(report.references).toHaveLength(18)
})

it('collects a graph for rule subscribers without exporting it by default', () => {
  const { outDir, file } = createProject()
  const events: string[] = []
  const sample = {
    meta: wechat.rules['wechat/api-version'].meta,
    create() {
      return {
        references(graph: ReferenceGraph) {
          events.push(String(graph.incoming.get('a.js')?.[0]?.from))
        },
        end() {
          events.push('end')
        },
      }
    },
  }

  file('app.js', "require('./a')")
  file('a.js', '')
  const result = analyze({
    outDir,
    extends: [],
    plugins: { local: { rules: { sample } } },
    rules: { 'local/sample': 'warn' },
  })

  expect(events).toStrictEqual(['app.js', 'end'])
  expect(result.references).toBeUndefined()
})

it('restores references in order and invalidates missing and higher priority targets', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const config = {
    outDir,
    extends: [],
    reportOptions: { includeReferences: true },
  }

  file('app.json', '{"pages":["home","next"]}')
  file('home.js', "require('./lib');wx.navigateTo({url:'/next'})")
  file('lib/index.js', '')
  file('home.wxml', '<image src="logo.png"/>')
  expect(rebuild({ ...config, reportOptions: {} }).references).toBeUndefined()
  const first = rebuild(config)

  expect(first.references?.map(item => item.to)).toStrictEqual([
    'home.js',
    'home.wxml',
    'lib/index.js',
  ])

  const { references = [] } = first

  for (const item of references) {
    item.to = 'mutated'
  }

  expect(rebuild(config)).toStrictEqual(analyze(config))
  file('next.js', '')
  file('lib.js', '')
  file('logo.png', 'bytes')
  const changed = rebuild(config)

  expect(changed).toStrictEqual(analyze(config))
  expect(changed.references?.map(item => item.to)).toStrictEqual([
    'home.js',
    'home.wxml',
    'next.js',
    'lib.js',
    'next.js',
    'logo.png',
  ])
  rmSync(join(outDir, 'next.js'))
  rmSync(join(outDir, 'logo.png'))
  expect(rebuild(config)).toStrictEqual(analyze(config))
  expect(rebuild({ ...config, reportOptions: {} }).references).toBeUndefined()
})

it('compares raw asset bytes across packages, ignores empty files and maps and regroups after deletion', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const config = { outDir, extends: ['performance'], exclude: ['skip.png'] }

  file('app.json', '{"subPackages":[{"root":"shop","pages":[]}]}')
  file('shop/c.png', '')
  file('a.map', 'x')
  file('b.js.map', 'x')
  file('empty.png', '')
  file('empty.jpg', '')

  for (const [path, byte] of [
    ['a.png', 255],
    ['b.png', 254],
    ['shop/c.png', 255],
    ['d.bin', 255],
    ['skip.png', 255],
  ] as const) {
    writeFileSync(join(outDir, path), Uint8Array.of(byte))
  }

  const result = rebuild(config)

  expect(result.sizeAnalysis).toMatchObject({
    duplicateBytes: 2,
    duplicateAssets: [
      { files: ['a.png', 'd.bin', 'shop/c.png'], bytes: 1, redundantBytes: 2 },
    ],
  })
  expect(
    result.findings.filter(item => item.rule === 'mp/duplicate-asset'),
  ).toMatchObject(
    ['d.bin', 'shop/c.png'].map(path => ({
      file: path,
      line: 1,
      column: 1,
      rule: 'mp/duplicate-asset',
      feature: 'Duplicate of a.png (1 B)',
      relatedLocations: [{ file: 'a.png', line: 1, column: 1 }],
    })),
  )
  rmSync(join(outDir, 'a.png'))
  expect(rebuild(config).sizeAnalysis?.duplicateAssets).toMatchObject([
    { files: ['d.bin', 'shop/c.png'] },
  ])
  writeFileSync(join(outDir, 'shop/c.png'), Uint8Array.of(254))
  expect(rebuild(config).sizeAnalysis?.duplicateAssets).toMatchObject([
    { files: ['b.png', 'shop/c.png'] },
  ])
  expect(
    analyze({ outDir, extends: [] }).sizeAnalysis?.duplicateAssets,
  ).toBeUndefined()
})

it('checks selected raw bytes against independent limits and reports the tightest package budget', () => {
  const { outDir, file } = createProject()
  const manifest = '{"subPackages":[{"root":"shop","pages":[]}]}'
  const main = manifest.length + 3
  const total = main + 50

  file('app.json', manifest)
  file('app.js', '✓')
  file('shop/a.png', 'x'.repeat(48))
  file('shop/a.js.map', '{}')
  file('shop/excluded.png', 'x'.repeat(500))
  const result = analyze({
    outDir,
    extends: [],
    exclude: ['shop/excluded.png'],
    maxPackageBytes: 50,
    rules: {
      'wechat/package-size': 'error',
      'wechat/main-package-size': ['warn', { maxBytes: main - 1 }],
      'wechat/total-package-size': ['error', { maxBytes: total - 1 }],
    },
  })

  expect(result.packages).toStrictEqual({ '': main, shop: 50 })
  expect(result.findings).toMatchObject([
    {
      file: '.',
      rule: 'wechat/main-package-size',
      severity: 'warn',
      feature: `${main} B > ${main - 1} B`,
    },
    {
      file: '.',
      rule: 'wechat/total-package-size',
      severity: 'error',
      feature: `${total} B > ${total - 1} B`,
    },
  ])
  expect(result.sizeAnalysis).toMatchObject({
    totalBytes: total,
    totalBudget: total - 1,
    budgets: { '': main - 1, shop: 50 },
    byPackage: {
      '': { json: manifest.length, script: 3 },
      shop: { asset: 50 },
    },
  })
  expect(result.sizeAnalysis?.largestFiles[0]).toStrictEqual({
    file: 'shop/a.png',
    kind: 'asset',
    package: 'shop',
    bytes: 48,
  })
})

it('keeps at most ten largest files and breaks ties by scan order', () => {
  const { file, outDir } = createProject()

  for (let i = 0; i < 12; i++) {
    file(`${String(i).padStart(2, '0')}.bin`, 'x')
  }

  file('z.bin', 'xx')
  const report = analyze({ outDir, extends: [] })

  expect(report.sizeAnalysis?.largestFiles).toHaveLength(10)
  expect(report.sizeAnalysis?.largestFiles.at(-1)?.file).toBe('08.bin')
})

it('ranks every selected npm artifact across owners, nested installs and cache hits', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = { outDir, extends: [], exclude: ['**/ignored.png'] }
  const scan = () => rebuild(options).sizeAnalysis

  file('app.json', '{"subPackages":[{"root":"shop","pages":[]}]}')

  for (let i = 0; i < 12; i++) {
    file(`other-${i}.bin`, 'x'.repeat(100))
  }

  file('node_modules/.pnpm/pkg/node_modules/@org/pkg/index.js', 'abc')
  file('shop/miniprogram_npm/@org/pkg/index.js.map', '1234')
  file('shop/miniprogram_npm/@org/pkg/ignored.png', 'ignore')
  file('node-modules/base/index.js', 'ab')
  file('node_modules/outer/node_modules/inner/data.png', 'xy')
  file('node_modules/.cache/entry.js', 'ignored')
  const initial = scan()

  expect(
    initial?.largestFiles.every(item => !item.file.includes('modules')),
  ).toBe(true)
  expect(initial?.dependencies).toStrictEqual([
    { name: '@org/pkg', bytes: 7, files: 2, byPackage: { '': 3, shop: 4 } },
    { name: 'base', bytes: 2, files: 1, byPackage: { '': 2 } },
    { name: 'inner', bytes: 2, files: 1, byPackage: { '': 2 } },
  ])
  expect(scan()).toStrictEqual(initial)
  file('node-modules/base/index.js', 'abcdefgh')
  expect(scan()?.dependencies?.[0]).toMatchObject({ name: 'base', bytes: 8 })
  expect(scan()).toStrictEqual(analyze(options).sizeAnalysis)
})

it('attributes shared main files and counts distinct targets per package pair on cache hits', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = { outDir, extends: [], exclude: ['skip.js'] }
  const reportOptions = { includeReferences: true, includeFileSizes: true }

  file(
    'app.json',
    '{"pages":["home","next"],"subPackages":[{"root":"sub","pages":["start"]}]}',
  )
  file('app.js', "require('./lib')")
  file('home.js', "require('./lib');wx.navigateTo({url:'/next'})")
  file('home.wxml', '<image src="/a.png"/>')
  file('home.json', '{"usingComponents":{"card":"/card"}}')
  file('card.js', '')
  file('card.wxml', '<view/>')
  file('next.js', '')
  file('next.wxml', '')
  file('lib.js', "require('./node_modules/@team/pkg/index')")
  file('node_modules/@team/pkg/index.js', "require('../../../lib')")
  file('sub/start.js', "require('../lib');require('../lib');require('../skip')")
  file('sub/start.wxml', '')
  file('skip.js', '')
  file('a.png', 'abc')
  file('orphan.js', '')
  const base = rebuild(options).sizeAnalysis

  expect(base).not.toHaveProperty('fileSizes')
  expect(base).not.toHaveProperty('mainPackageSources')
  expect(base).not.toHaveProperty('packageReferences')
  const sizes = rebuild({ ...options, reportOptions }).sizeAnalysis

  expect(sizes?.fileSizes).toHaveLength(15)
  expect(sizes?.largestFiles).toHaveLength(10)
  expect(sizes?.fileSizes?.reduce((sum, item) => sum + item.bytes, 0)).toBe(
    sizes?.totalBytes,
  )
  expect(sizes?.mainPackageSources).toStrictEqual(
    expect.arrayContaining([
      expect.objectContaining({
        file: 'node_modules/@team/pkg/index.js',
        entries: ['app', 'home'],
        dependency: '@team/pkg',
      }),
      expect.objectContaining({ file: 'next.js', entries: ['next'] }),
      expect.objectContaining({ file: 'card.wxml', entries: ['home'] }),
      { file: 'a.png', bytes: 3, entries: ['home'] },
    ]),
  )
  expect(sizes?.mainPackageSources?.map(item => item.file)).not.toContain(
    'orphan.js',
  )
  expect(sizes?.packageReferences).toStrictEqual([
    {
      from: 'sub',
      to: '',
      references: 2,
      files: 1,
      bytes: "require('./node_modules/@team/pkg/index')".length,
    },
  ])
  expect(rebuild({ ...options, reportOptions }).sizeAnalysis).toStrictEqual(
    sizes,
  )
  file('lib.js', 'foo()')
  expect(rebuild({ ...options, reportOptions })).toStrictEqual(
    analyze({ ...options, reportOptions }),
  )
})

it.each([
  ['mp-weixin', 'wxml', 'wxss'],
  ['mp-alipay', 'axml', 'acss'],
  ['mp-toutiao', 'ttml', 'ttss'],
  ['mp-qq', 'qml', 'qss'],
  ['mp-baidu', 'swan', 'css'],
  ['mp-xhs', 'xhsml', 'css'],
] as const)(
  'uses the %s template and stylesheet for attribution and unused declarations',
  (platform, template, style) => {
    const { file, outDir } = createProject()

    file('app.json', '{"pages":["home","other"]}')
    file('home.js', '')
    file('other.js', '')
    file(`home.${template}`, '<view class="card"/>')
    file(`other.${template}`, '<view/>')
    file(`home.${style}`, '.card{} .unused{}')
    const options = {
      outDir,
      platform,
      extends: [],
      reportOptions: { includeReferences: true },
      rules: { 'mp/unused-page': 'warn', 'mp/unused-style': 'warn' } as const,
    }
    const report = analyze(options)

    expect(report.sizeAnalysis?.mainPackageSources).toContainEqual({
      file: `home.${style}`,
      entries: ['home'],
      bytes: 17,
    })
    expect(report.findings).toMatchObject([
      { rule: 'mp/unused-page', file: 'app.json', line: 1, column: 18 },
      { rule: 'mp/unused-style', file: `home.${style}`, line: 1, column: 9 },
    ])
    file(`home.${template}`, '<navigator url="/other" class="card unused"/>')
    expect(analyze(options).findings).toStrictEqual([])
  },
)

it('revalidates renamed dependencies and settings on consecutive scans', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(wechat)

  function check(level: 'error' | 'warn' = 'warn') {
    const options = {
      outDir,
      extends: [],
      rules: { 'js/array-at': level },
      reportOptions: { includeReferences: true, includeFileSizes: true },
    }
    let hits = 0
    const report = scan(options, (_, { stats }) => {
      hits = stats.cacheHits
    })

    expect(report).toStrictEqual(analyze(options))

    return {
      hits,
      report,
    }
  }

  file('app.js', "require('./dep');items.at(0)")
  file('stable.js', 'App({})')
  check()
  expect(check().hits).toBe(2)
  file('dep.js', 'module.exports=1')
  expect(check().hits).toBe(1)
  renameSync(join(outDir, 'dep.js'), join(outDir, 'renamed.js'))
  expect(check()).toMatchObject({ hits: 1, report: { references: [] } })
  file('app.js', "require('./renamed');items.at(0)")
  expect(check().report.references).toMatchObject([
    { from: 'app.js', to: 'renamed.js' },
  ])
  file('renamed.js', 'module.exports=2')
  expect(check().hits).toBe(1)
  expect(check('error')).toMatchObject({
    hits: 0,
    report: {
      findings: [
        {
          file: 'app.js',
          rule: 'js/array-at',
          line: 1,
          column: 28,
          severity: 'error',
        },
      ],
    },
  })
  expect(check('error').hits).toBe(3)
  rmSync(join(outDir, 'renamed.js'))
  expect(check('error')).toMatchObject({ hits: 1, report: { references: [] } })
})

it('ranks exclusive transitive loads and duplicate savings and invalidates shared cycles', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = {
    outDir,
    extends: [],
    rules: { 'mp/duplicate-asset': 'warn' as const },
    reportOptions: { includeReferences: true },
  }

  file(
    'app.json',
    '{"pages":["home"],"subPackages":[{"root":"shop","pages":["index"]},{"root":"other","pages":["index"]}]}',
  )
  file('home.js', "require('./shared')")
  file('shared.js', 'shared()')
  file(
    'shop/index.js',
    "require('../lib');require('../shared');require('../used')",
  )
  file('other/index.js', '')
  file('untraced.js', "require('./used')")
  file('used.js', 'used()')
  const lib = "require('./miniprogram_npm/@org/pkg/index')"

  file('lib.js', lib)
  file('miniprogram_npm/@org/pkg/index.js', "require('./util')")
  file('miniprogram_npm/@org/pkg/util.js', "require('../../../lib')")
  file('miniprogram_npm/@org/pkg/util.js.map', '{}')
  file('a.png', 'abc')
  file('shop/b.png', 'abc')
  file('other/c.png', 'abc')
  const first = rebuild(options).sizeAnalysis

  expect(first?.recommendations).toMatchObject([
    {
      kind: 'move-dependency',
      scope: 'main',
      status: 'recommended',
      target: 'shop',
      dependency: '@org/pkg',
      files: [
        'lib.js',
        'miniprogram_npm/@org/pkg/index.js',
        'miniprogram_npm/@org/pkg/util.js',
      ],
      estimatedBytes:
        lib.length + "require('./util')require('../../../lib')".length,
    },
    {
      kind: 'deduplicate',
      scope: 'total',
      files: ['a.png', 'other/c.png', 'shop/b.png'],
      estimatedBytes: 6,
      retainedFiles: ['a.png'],
      theoreticalBytes: 6,
    },
  ])
  expect(rebuild(options).sizeAnalysis).toStrictEqual(first)
  file('other/index.js', "require('../miniprogram_npm/@org/pkg/util')")
  expect(rebuild(options).sizeAnalysis?.recommendations).toStrictEqual(
    first?.recommendations?.slice(-1),
  )
  expect(rebuild(options).sizeAnalysis).toStrictEqual(
    analyze(options).sizeAnalysis,
  )
})

it('protects page siblings and npm packages with mixed consumers', () => {
  const { outDir, file } = createProject()

  file(
    'app.json',
    '{"pages":["home"],"subPackages":[{"root":"sub","pages":["index"]}]}',
  )
  file('home.js', "require('./node_modules/demo/shared')")
  file('home.wxml', '<view/>')
  file(
    'sub/index.js',
    "require('../home');require('../node_modules/demo/private')",
  )
  file('node_modules/demo/shared.js', 'shared()')
  file('node_modules/demo/private.js', 'privateFn()')
  expect(
    analyze({ outDir, extends: [], reportOptions: { includeReferences: true } })
      .sizeAnalysis?.recommendations,
  ).toBeUndefined()
})
