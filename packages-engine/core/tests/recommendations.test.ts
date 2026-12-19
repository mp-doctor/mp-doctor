import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { PlatformContext } from '@mp-doctor/types'
import { expect, it, vi } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

function fixture(independent = false) {
  const { file, outDir, root } = createProject()
  const options = {
    outDir,
    extends: [],
    rules: { 'mp/duplicate-asset': 'warn' as const },
    reportOptions: { includeReferences: true },
  }

  function manifest(isolated: boolean) {
    file(
      'app.json',
      JSON.stringify({
        pages: ['home'],
        subPackages: [
          { root: 'shop/', pages: ['index'], independent: isolated },
          { root: 'other', pages: [] },
        ],
      }),
    )
  }

  manifest(independent)
  file('home.js', 'Page({})')
  file('shop/index.js', "require('../lib')")
  file('lib.js', 'abc')

  return {
    root,
    file,
    options,
    manifest,
    actions: () => analyze(options).sizeAnalysis?.recommendations,
  }
}

it('blocks independent loads left in main and refreshes the policy on rebuild', () => {
  const { file, options, manifest } = fixture(true)
  const rebuild = core.createIncrementalAnalyzer(wechat)

  file('home.js', "require('./shared')")
  file('lib.js', "require('./shared')")
  file('shared.js', 'abc')
  expect(rebuild(options).sizeAnalysis?.recommendations).toMatchObject([
    {
      status: 'blocked',
      files: ['lib.js'],
      reasons: [{ code: 'package-boundary', file: 'shared.js' }],
    },
  ])
  manifest(false)
  const normal = rebuild(options)

  expect(normal.sizeAnalysis?.recommendations).toMatchObject([
    { status: 'recommended', files: ['lib.js'] },
  ])
  expect(normal).toStrictEqual(analyze(options))
  file('lib.js', "require('./other/x')")
  file('other/x.js', 'x()')
  expect(rebuild(options).sizeAnalysis?.recommendations).toMatchObject([
    {
      status: 'blocked',
      reasons: [{ code: 'package-boundary', file: 'other/x.js' }],
    },
  ])
})

it('projects the whole component including empty siblings and local assets', () => {
  const { file, actions } = fixture(true)

  file('shop/index.js', '')
  file('shop/index.json', '{"usingComponents":{"card":"/card"}}')
  file('card.js', "require('./lib')")
  file('card.json', '{"component":true}')
  file('card.wxml', '<image src="/a.png"/>')
  file('card.wxss', '')
  file('a.png', 'abc')
  expect(actions()).toMatchObject([
    {
      status: 'recommended',
      target: 'shop',
      files: [
        'a.png',
        'card.js',
        'card.json',
        'card.wxml',
        'card.wxss',
        'lib.js',
      ],
    },
  ])
  file(
    'app.json',
    '{"usingComponents":{"card":"/card"},"subpackages":[{"root":"shop","pages":["index"]}]}',
  )
  expect(actions()).toBeUndefined()
})

it('protects shared runtimes and detects destination collisions including excluded paths', () => {
  const { file, options, actions } = fixture()

  file('shop/index.js', "require('../lib');require('../runtime-abcd12')")
  file('runtime-abcd12.js', "require('./helper')")
  file('helper.js', 'abc')
  expect(actions()).toMatchObject([{ files: ['lib.js'] }])
  file('shop/lib.js', 'abc')
  expect(
    analyze({ ...options, exclude: ['shop/lib.js'] }).sizeAnalysis
      ?.recommendations,
  ).toMatchObject([
    {
      status: 'blocked',
      reasons: [{ code: 'destination-exists', file: 'shop/lib.js' }],
    },
  ])
})

it('allows exact package limits and reports the excess for one byte less', () => {
  const { options } = fixture()
  const scan = (maxBytes: number) =>
    analyze({
      ...options,
      rules: { 'wechat/package-size': ['error', { maxBytes }] },
    })
  const bytes = "require('../lib')".length
  const exact = scan(bytes + 3)
  const main = Number(exact.packages[''])

  expect(exact.sizeAnalysis?.recommendations).toMatchObject([
    {
      status: 'recommended',
      projection: {
        main: { before: main, after: main - 3 },
        target: {
          before: bytes,
          after: bytes + 3,
          budget: bytes + 3,
          excessBytes: 0,
        },
      },
    },
  ])
  expect(scan(bytes + 2).sizeAnalysis?.recommendations).toMatchObject([
    {
      status: 'blocked',
      reasons: [{ code: 'budget-exceeded' }],
      projection: { target: { excessBytes: 1 } },
    },
  ])
})

it('preserves computed load evidence on cache hits and clears it after edits', () => {
  const { options, file } = fixture()
  const rebuild = core.createIncrementalAnalyzer(wechat)

  file('home.js', "require('./'+name)")
  const report = rebuild(options)

  expect(report.sizeAnalysis?.recommendations).toMatchObject([
    {
      status: 'review',
      reasons: [{ code: 'dynamic-reference', file: 'home.js' }],
    },
  ])
  expect(rebuild(options)).toStrictEqual(report)
  file(
    'home.js',
    '/* require(name) */ function local(require){ require(name) }',
  )
  expect(rebuild(options).sizeAnalysis?.recommendations).toMatchObject([
    { status: 'recommended' },
  ])
  file('home.wxml', '<image src="{{path}}"/>')
  expect(rebuild(options)).toStrictEqual(analyze(options))
  expect(rebuild(options).sizeAnalysis?.recommendations).toMatchObject([
    { status: 'review' },
  ])
})

it('keeps independent copies and merges within a root without collecting references', () => {
  const { options, file } = fixture(true)

  for (const path of ['a.png', 'shop/a.png', 'shop/b.png', 'other/c.png']) {
    file(path, 'abc')
  }

  expect(
    analyze({ ...options, reportOptions: {} }).sizeAnalysis?.recommendations,
  ).toMatchObject([
    {
      kind: 'deduplicate',
      estimatedBytes: 6,
      theoreticalBytes: 9,
      retainedFiles: ['a.png', 'shop/a.png'],
      reasons: [{ code: 'retained-copy', file: 'shop/a.png' }],
    },
  ])
})

it('reserves migrating assets and never assigns their bytes to a second action', () => {
  const { file, actions } = fixture()

  file('shop/index.js', '')
  file('shop/index.wxml', '<image src="/a.png"/>')
  file('a.png', 'abc')
  file('shop/copy.png', 'abc')
  expect(actions()).toMatchObject([
    { kind: 'move-file', estimatedBytes: 3, status: 'recommended' },
    {
      kind: 'deduplicate',
      estimatedBytes: 0,
      status: 'blocked',
      theoreticalBytes: 3,
      reasons: [{ code: 'overlap', file: 'a.png' }],
    },
  ])
})

it('keeps the baseline and previous cache intact when package assessment fails', () => {
  const { options, file, root } = fixture()
  const baseline = join(root, 'baseline.json')
  const hits: number[] = []
  const canReferencePackage = vi.fn<() => boolean>(() => true)
  const rebuild = core.createIncrementalAnalyzer(
    {
      ...wechat,
      cacheDependencies: (path, kind) => wechat.cacheDependencies?.(path, kind),
      setup(context) {
        return {
          ...wechat.setup?.(context),
          canReferencePackage,
        }
      },
    },
    (_, { stats }) => {
      hits.push(stats.cacheHits)
    },
  )

  file('a.png', 'abc')
  file('shop/b.png', 'abc')
  const first = rebuild(options)

  file('lib.js', 'changed')
  canReferencePackage.mockImplementationOnce(() => {
    throw new Error('Package check failed')
  })
  expect(() => rebuild({ ...options, baseline, updateBaseline: true })).toThrow(
    'Package check failed',
  )
  expect(existsSync(baseline)).toBe(false)
  file('lib.js', 'abc')
  expect(rebuild(options)).toStrictEqual(first)
  expect(hits.at(-1)).toBe(3)
})

it('rejects asynchronous package policies during size assessment', () => {
  const { options, file } = fixture()

  file('a.png', 'abc')
  file('shop/b.png', 'abc')
  const adapter = {
    ...wechat,
    setup(context: PlatformContext) {
      return {
        ...wechat.setup?.(context),
        canReferencePackage: async () => true,
      }
    },
  }

  // @ts-expect-error Simulate an asynchronous hook from an untyped adapter.
  expect(() => core.analyze(adapter, options)).toThrow(
    'canReferencePackage must run synchronously',
  )
})
