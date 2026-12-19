import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join, relative } from 'node:path'
import type {
  MpDoctorOptions,
  PlatformAdapter,
  RuleFile,
} from '@mp-doctor/types'
import { expect, it, vi } from 'vitest'
import { analyze, astType, core, createProject, wechat } from '#testing'

function scan(outDir: string, options: MpDoctorOptions, run = analyze) {
  const spy = vi.spyOn(fs, 'readFileSync')

  syncBuiltinESMExports()

  try {
    const report = run({ outDir, ...options })
    const reads = spy.mock.calls
      .map(([path]) => relative(outDir, String(path)))
      .filter(path => !path.startsWith('..'))

    return {
      report,
      reads,
    }
  } finally {
    spy.mockRestore()
    syncBuiltinESMExports()
  }
}

it('reads only the app manifest for size checks and preserves subpackage ownership, byte counts, and exclusions', () => {
  const { outDir, file } = createProject()
  const app = '{"subPackages":[{"root":"sub","pages":[]}]}'

  file('app.json', app)
  file('sub/page.js', '\uFEFF(')
  file('sub/page.js.map', '{')
  file('sub/page.json', '{')
  file('sub/page.wxss', 'a{')
  file('sub/page.wxml', '<view/>')
  file('sub/excluded.js', 'ignored')
  const { report, reads } = scan(outDir, {
    extends: ['performance'],
    exclude: ['sub/excluded.js'],
  })

  expect(reads).toStrictEqual(['app.json'])
  expect(report).toMatchObject({
    files: 6,
    packages: { '': app.length, sub: 15 },
    findings: [
      {
        rule: 'mp/source-map-in-package',
        file: 'sub/page.js.map',
        line: 1,
        column: 1,
        package: 'sub',
      },
    ],
  })
})

it('loads source maps on matches and skips excluded dependencies for disabled prototype checks', () => {
  const { outDir, file } = createProject()

  file('a.js', 'Intl.x; Intl.y')
  file(
    'a.js.map',
    '{"version":3,"sources":["a.ts"],"names":[],"mappings":"AAAA"}',
  )
  file('b.js', "const lib = require('./lib');lib.at(0)")
  file('b.js.map', '{')
  file('lib.js', 'exports.at = f')
  file('page.wxss', 'a{display:grid}')
  file('page.wxml', '<ad/>')
  const { report, reads } = scan(outDir, {
    extends: [],
    exclude: ['lib.js'],
    rules: { 'js/no-intl': 'warn', 'css/grid': 'off' },
  })

  expect(reads).toStrictEqual(['a.js', 'a.js.map', 'b.js'])
  expect(report.findings).toMatchObject([
    {
      rule: 'js/no-intl',
      file: 'a.js',
      line: 1,
      column: 1,
      source: { file: 'a.ts' },
    },
    {
      rule: 'js/no-intl',
      file: 'a.js',
      line: 1,
      column: 9,
      source: { file: 'a.ts' },
    },
  ])
})

it('reuses matching manifests and reads excluded component declarations in template-only scans', () => {
  const { outDir, file } = createProject()

  file('app.json', '{}')
  file('a.json', '{"usingComponents":{"ad":"plugin://demo/ad"}}')
  file('a.wxml', '<ad/>')
  file('b.wxml', '<ad/>')
  file('b.js', 'App({})')
  file('b.wxss', 'a{}')
  const { reads } = scan(outDir, {})

  expect(reads.filter(path => path.endsWith('.json'))).toStrictEqual([
    'app.json',
    'a.json',
  ])
  const result = scan(outDir, {
    extends: [],
    exclude: ['a.json'],
    rules: { 'wechat/component-version': 'warn' },
  })

  expect(result.reads).toStrictEqual(['app.json', 'a.wxml', 'a.json', 'b.wxml'])
  expect(result.report.findings).toMatchObject([
    { rule: 'wechat/component-version', file: 'b.wxml', line: 1, column: 1 },
  ])
})

it('shares the export index across forward and backward references and reuses preparsed syntax trees', () => {
  const { outDir, file } = createProject()
  const preloaded = new Map<string, RuleFile['ast']>()
  const visited = new Map<string, RuleFile['ast']>()
  const platform: PlatformAdapter = {
    ...wechat,
    setup(context) {
      const hooks = wechat.setup?.(context)
      const parse = context.parseScript

      vi.spyOn(context, 'parseScript').mockImplementation(name => {
        const ast = parse?.(name)

        preloaded.set(name, ast)

        return ast
      })

      return {
        ...hooks,
        inspectKinds: ['script'],
        inspect(input) {
          visited.set(input.filename, input.ast)
        },
      }
    },
  }

  file('a.js', 'exports.at = f')
  file('b.js', "const a=require('./a'), c=require('./c');a.at();c.at();c.at()")
  file('c.js', 'exports.at = f')

  expect(core.analyze(platform, { outDir }).findings).toStrictEqual([])
  expect([...preloaded.keys()]).toStrictEqual(['c.js'])
  expect(preloaded.get('c.js')).toBeDefined()
  expect(visited.get('c.js')).toBe(preloaded.get('c.js'))
})

it('reports early dependency parse errors once during the file scan and skips excluded files', () => {
  const { outDir, file } = createProject()

  file('a.js', "const lib=require('./z');lib.at()")
  file('b.js', 'Intl.x')
  file('z.js', '(')
  file('z.js.map', '{')
  const { report, reads } = scan(outDir, {})

  expect(reads.filter(path => path === 'z.js')).toHaveLength(1)
  expect(report.findings).toMatchObject([
    { rule: 'js/array-at', file: 'a.js', line: 1, column: 30 },
    { rule: 'js/no-intl', file: 'b.js', line: 1, column: 1 },
    { rule: 'parse/error', file: 'z.js', line: 1, column: 1 },
    { rule: 'parse/error', file: 'z.js', line: 1, column: 2 },
  ])
  expect(analyze({ outDir, exclude: ['z.js'] }).findings).toStrictEqual(
    report.findings.slice(0, 2),
  )
})

it('reports regex, selector, manifest, and source map errors when only parse errors are enabled', () => {
  const { outDir, file } = createProject()

  file('a.js', 'new RegExp("[")')
  file('a.wxss', 'a:bad) {}')
  file('app.json', '{"pages":1}')
  file('b.wxml', '<ad/>')
  file('b.wxml.map', '{')
  file('valid.js', 'Intl.x')

  const result = analyze({
    outDir,
    extends: [],
    rules: { 'parse/error': 'error' },
  })

  expect(result.findings).toMatchObject([
    { rule: 'parse/error', file: 'a.js', line: 1, column: 1 },
    { rule: 'parse/error', file: 'a.wxss', line: 1, column: 1 },
    { rule: 'parse/error', file: 'app.json', line: 1, column: 10 },
    { rule: 'parse/error', file: 'b.wxml', line: 1, column: 1 },
  ])
})

it('respects analyzer and platform file types without parsing files for raw text hooks', () => {
  const { outDir, file } = createProject()
  const seen: string[] = []
  const platform: PlatformAdapter = {
    ...wechat,
    setup() {
      return {
        inspectKinds: ['style'],
        inspect(input) {
          seen.push(`platform ${astType(input)}`)
        },
      }
    },
  }

  file('a.js', 'Intl.x')
  file('b.wxss', 'a{}')
  file('c.json', '{}')

  const sample = {
    meta: wechat.rules['wechat/api-version'].meta,
    create() {
      return {
        beforeFile(input: RuleFile) {
          seen.push(`raw ${input.code}`)
        },
        analyzer() {
          return Object.assign(
            (input: RuleFile) => {
              seen.push(`shared ${astType(input)}`)
            },
            { kinds: ['script'] as const },
          )
        },
      }
    },
  }

  core.analyze(platform, {
    outDir,
    extends: [],
    plugins: { local: { rules: { sample } } },
    rules: { 'local/sample': 'warn' },
  })

  expect(seen).toStrictEqual([
    'raw Intl.x',
    'shared Program',
    'raw a{}',
    'platform root',
    'raw {}',
  ])
})

it('skips unchanged text and maps, isolates reports and rechecks same-size edits', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = { targets: { chrome: '80' } }

  file('a.js', 'items.at(0)')
  file(
    'a.js.map',
    '{"version":3,"sources":["a.ts"],"names":[],"mappings":"AAAA"}',
  )
  file('b.wxss', 'a{display:grid}')
  file('c.wxml', '<ad/>')
  const first = rebuild({ outDir, ...options })

  first.findings[0]!.source!.file = 'mutated.ts'
  const second = scan(outDir, options, rebuild)

  expect(second.reads).toStrictEqual([])
  expect(second.report).toStrictEqual(analyze({ outDir, ...options }))
  expect(second.report.findings[0]).toMatchObject({
    rule: 'js/array-at',
    file: 'a.js',
    line: 1,
    source: { file: 'a.ts' },
  })
  second.report.findings[0]!.support.chrome!.status = 'supported'
  const path = join(outDir, 'c.wxml')
  const original = fs.statSync(path)

  file('c.wxml', '<xx/>')
  fs.utimesSync(path, original.atime, original.mtime)
  const third = scan(outDir, options, rebuild)

  expect(third.reads).toStrictEqual(['c.wxml'])
  expect(third.report).toStrictEqual(analyze({ outDir, ...options }))
  expect(third.report.findings).toHaveLength(2)
  expect(
    scan(outDir, options, core.createIncrementalAnalyzer(wechat)).reads,
  ).toContain('a.js')
})

it('invalidates all importers for changed, shadowed and deleted excluded dependencies', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = { outDir, exclude: ['lib.js', 'lib/**'] }

  function check() {
    const report = rebuild(options)

    expect(report).toStrictEqual(analyze(options))

    return report.findings.map(item => item.rule)
  }

  file('a.js', "const mod=require('./lib');mod.at(0)")
  file('z.js', "const mod=require('./lib');mod.at(1)")
  file('lib/index.js', 'exports.at = f')
  expect(check()).toStrictEqual([])
  expect(check()).toStrictEqual([])
  file('lib/index.js', 'exports.xx = f')
  expect(check()).toStrictEqual(['js/array-at', 'js/array-at'])
  file('lib.js', 'exports.at = f')
  expect(check()).toStrictEqual([])
  fs.unlinkSync(join(outDir, 'lib.js'))
  fs.unlinkSync(join(outDir, 'lib/index.js'))
  expect(check()).toContain('wechat/missing-reference')
  file('lib.js', 'exports.at = f')
  expect(check()).toStrictEqual([])
})

it('refreshes package ownership, component metadata, and source map diagnostics on rebuild', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = { outDir, maxPackageBytes: 1 }

  function check() {
    const result = rebuild(options)

    expect(result).toStrictEqual(analyze(options))

    return result
  }

  file('app.json', '{}')
  file('sub/a.json', '{}')
  file('sub/a.wxml', '<ad/>')
  file('sub/a.wxss', '#item{color:red}')
  file('sub/a.js', 'Intl.x')
  expect(check().findings).toContainEqual(
    expect.objectContaining({
      rule: 'wechat/component-version',
      file: 'sub/a.wxml',
      line: 1,
      column: 1,
    }),
  )
  file(
    'sub/a.json',
    '{"component":true,"usingComponents":{"ad":"plugin://demo/ad"}}',
  )
  file('sub/a.js.map', '{')
  expect(check().findings.map(item => item.rule)).toStrictEqual([
    'parse/error',
    'js/no-intl',
    'wechat/component-selector',
    'wechat/package-size',
  ])
  file('app.json', '{"subPackages":[{"root":"sub","pages":[]}]}')
  file(
    'sub/a.js.map',
    '{"version":3,"sources":["page.ts"],"names":[],"mappings":"AAAA"}',
  )
  expect(check().findings[0]).toMatchObject({
    rule: 'js/no-intl',
    file: 'sub/a.js',
    package: 'sub',
    source: { file: 'page.ts' },
  })
  fs.unlinkSync(join(outDir, 'sub/a.js.map'))
  fs.unlinkSync(join(outDir, 'sub/a.json'))
  expect(check().findings[0]).not.toHaveProperty('source')
  file('sub/a.js', '(')
  expect(check().findings[0]).toMatchObject({
    rule: 'parse/error',
    file: 'sub/a.js',
    line: 1,
    column: 2,
  })
  file('sub/a.js', 'App({})')
  expect(check().findings.map(item => item.rule)).not.toContain('parse/error')
})

it('reapplies baseline and failure settings on cache hits and discards incompatible configurations', () => {
  const { root, outDir, file } = createProject()
  const output = vi.fn<() => void>()
  const rebuild = core.createIncrementalAnalyzer(wechat, output)
  const options = {
    outDir,
    baseline: join(root, 'baseline.json'),
    failOn: 'warn' as const,
  }

  file('a.js', 'items.at(0)')
  expect(rebuild({ ...options, updateBaseline: true }).failed).toBe(false)
  expect(rebuild(options).summary.existing).toBe(1)
  fs.writeFileSync(options.baseline, '{"version":1,"counts":{}}')
  expect(rebuild(options).failed).toBe(true)
  expect(rebuild({ ...options, failOn: 'never' }).failed).toBe(false)
  expect(
    rebuild({ ...options, targets: { chrome: '120' } }).findings[0]?.severity,
  ).toBe('info')
  expect(
    rebuild({ ...options, rules: { 'js/array-at': 'off' } }).findings,
  ).toStrictEqual([])
  expect(output).toHaveBeenCalledTimes(6)
})

it('runs third-party callbacks and derived platform hooks on every build', () => {
  const { outDir, file } = createProject()
  const check = vi.fn<() => never[]>(() => [])
  const script = vi.fn<() => void>()
  const create = () => ({
    script,
  })
  const inspect = vi.fn<() => void>()
  const local = {
    rules: {
      sample: { meta: wechat.rules['wechat/api-version'].meta, create },
    },
  }
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const custom = core.createIncrementalAnalyzer({
    ...wechat,
    setup() {
      return {
        inspect,
      }
    },
  })

  file('a.js', 'Intl.x')

  for (let i = 0; i < 2; i++) {
    rebuild({
      outDir,
      customRules: [
        { id: 'custom/test', feature: 'Test', suggestion: 'Fix', check },
      ],
    })
    rebuild({ outDir, plugins: { local }, rules: { 'local/sample': 'warn' } })
    custom({ outDir })
  }

  expect(check).toHaveBeenCalledTimes(2)
  expect(script).toHaveBeenCalledTimes(2)
  expect(inspect).toHaveBeenCalledTimes(2)
})

it('reuses rewritten text and rechecks files when declared inputs or output directories change', () => {
  const first = createProject()
  const second = createProject()
  const visits: string[] = []
  let input = 'one.txt'
  const rebuild = core.createIncrementalAnalyzer({
    name: 'demo',
    defaultOutDir: 'build',
    cacheDependencies: () => [input],
    setup() {
      return {
        inspectKinds: ['script'],
        inspect({ filename }) {
          visits.push(filename)
        },
      }
    },
  })

  first.file('main.js', 'Intl.x')
  second.file('main.js', 'Intl.x')
  const options = { outDir: first.outDir }
  const original = rebuild(options)

  fs.unlinkSync(join(first.outDir, 'main.js'))
  first.file('main.js', 'Intl.x')
  expect(rebuild(options)).toStrictEqual(original)
  expect(visits).toStrictEqual(['main.js'])
  input = 'two.txt'
  rebuild(options)
  first.file('two.txt', 'data')
  rebuild(options)
  rebuild({ outDir: second.outDir })
  expect(visits).toHaveLength(4)
})

it('avoids source map reads for suppressed module calls when parse errors are disabled', () => {
  const { file, outDir } = createProject()

  file('a.js', "const z=require('./z');z.at(0)")
  file('a.js.map', '{')
  file('z.js', 'exports.at=f')
  const { reads, report } = scan(outDir, {
    extends: [],
    rules: { 'js/array-at': 'warn' },
  })

  expect(reads).toStrictEqual(['a.js', 'z.js'])
  expect(report.findings).toStrictEqual([])
})

it('checks component selectors against excluded manifests across rebuilds', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = {
    outDir,
    extends: [],
    rules: { 'wechat/component-selector': 'warn' },
    exclude: ['card.json'],
  } satisfies MpDoctorOptions

  function check() {
    const result = rebuild(options)

    expect(result).toStrictEqual(analyze(options))
    expect(result.files).toBe(1)

    return result.findings
  }

  file('card.wxss', '\n#item{color:red}')
  expect(check()).toStrictEqual([])
  file('card.json', '{"component":true}')
  const expected = [
    {
      rule: 'wechat/component-selector',
      file: 'card.wxss',
      line: 2,
      column: 1,
    },
  ]

  expect(check()).toMatchObject(expected)
  expect(check()).toMatchObject(expected)
  file('card.json', '{"component":false}')
  expect(check()).toStrictEqual([])
  file('card.json', '{"component":true}')
  expect(check()).toMatchObject(expected)
  fs.unlinkSync(join(outDir, 'card.json'))
  expect(check()).toStrictEqual([])
})

it('reads only same-sized asset candidates once and reuses untouched binary digests', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options: MpDoctorOptions = {
    extends: [],
    rules: { 'mp/duplicate-asset': 'warn' },
  }

  file('a.png', 'a')
  file('b.png', 'b')
  file('c.png', 'b')
  file('unique.png', 'abc')
  expect(scan(outDir, { extends: [] }).reads).toStrictEqual([])
  expect(scan(outDir, options, rebuild).reads).toStrictEqual([
    'a.png',
    'b.png',
    'c.png',
  ])
  expect(scan(outDir, options, rebuild).reads).toStrictEqual([])
  file('b.png', 'a')
  const { reads, report } = scan(outDir, options, rebuild)

  expect(reads).toStrictEqual(['b.png'])
  expect(report.sizeAnalysis?.duplicateAssets).toMatchObject([
    { files: ['a.png', 'b.png'] },
  ])
})

it('counts actual visits separately from cache restores and size-only files', () => {
  const { outDir, file } = createProject()
  const counts: unknown[] = []
  const rebuild = core.createIncrementalAnalyzer(wechat, (_, { stats }) => {
    expect(stats.durationMs).toBeGreaterThanOrEqual(0)
    counts.push(stats)
  })
  const options = {
    outDir,
    extends: [],
    rules: { 'js/array-at': 'warn' as const },
  }

  file('one.js', 'items.at(0)')
  file('two.js', 'App({})')
  file('logo.png', 'abc')
  expect(rebuild(options)).toStrictEqual(core.analyze(wechat, options))
  rebuild(options)
  file('two.js', 'items.at(-1)')
  rebuild(options)
  rebuild({ ...options, plugins: {} })
  rebuild({ ...options, extends: ['size'] })
  expect(counts).toMatchObject([
    { cacheHits: 0, analyzedFiles: 2, skippedFiles: 1 },
    { cacheHits: 2, analyzedFiles: 0, skippedFiles: 1 },
    { cacheHits: 1, analyzedFiles: 1, skippedFiles: 1 },
    { cacheHits: 0, analyzedFiles: 2, skippedFiles: 1 },
    { cacheHits: 0, analyzedFiles: 3, skippedFiles: 0 },
  ])
})

it('reuses small JSON reads while still checking changed and oversized manifests', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)

  file('app.json', '{}')
  file('page.json', '{}')
  file('large.json', JSON.stringify({ padding: 'x'.repeat(1024) }))
  rebuild({ outDir })
  expect(scan(outDir, {}, rebuild).reads).toStrictEqual(['large.json'])
  file('page.json', '{!')
  const { report, reads } = scan(outDir, {}, rebuild)

  expect(reads).toContain('page.json')
  expect(report).toStrictEqual(analyze({ outDir }))
  expect(report.findings).toMatchObject([
    { rule: 'parse/error', file: 'page.json', line: 1, column: 2 },
  ])
})

it('defers unchanged source maps until a new diagnostic needs its original position', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)

  file('app.js', 'App({})')
  file('app.js.map', '{"version":3,"sources":["app.ts"],"mappings":"AAAA"}')
  expect(scan(outDir, {}, rebuild).reads).toContain('app.js.map')
  file('app.js', 'Page({})')
  expect(scan(outDir, {}, rebuild).reads).toStrictEqual(['app.js'])
  file('app.js', 'Intl.x')
  const traced = scan(outDir, {}, rebuild)

  expect(traced.reads).toContain('app.js.map')
  expect(traced.report.findings).toMatchObject([
    {
      rule: 'js/no-intl',
      file: 'app.js',
      line: 1,
      column: 1,
      source: { file: 'app.ts', line: 1, column: 1 },
    },
  ])
  file('app.js.map', '{')
  expect(rebuild({ outDir })).toStrictEqual(analyze({ outDir }))
  file('app.js', 'App({})')
  expect(rebuild({ outDir }).findings).toMatchObject([
    { rule: 'parse/error', file: 'app.js', line: 1, column: 1 },
  ])
})
