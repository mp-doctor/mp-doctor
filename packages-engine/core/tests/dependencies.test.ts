import type { PlatformAdapter, RuleFile } from '@mp-doctor/types'
import { expect, it, vi } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

it('resolves imports and maps by path for repeated scripts across rebuilds', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = { outDir, exclude: ['*/lib.js'] }

  for (const name of ['a', 'b', 'c', 'd']) {
    file(`${name}/main.js`, "const lib=require('./lib');lib.at(0);[1].at(0)")
    file(
      `${name}/main.js.map`,
      JSON.stringify({
        version: 3,
        sources: [`${name}.ts`],
        names: [],
        mappings: 'AAAA',
      }),
    )
  }

  file('a/lib.js', 'exports.at=f')
  file('b/lib.js', 'exports.at=f')
  file('c/lib.js', 'exports.x=f')
  file('d/lib.js', 'exports.at=f')

  const first = rebuild(options)

  expect(
    first.findings.map(({ rule, file: path, line, column, source }) => [
      rule,
      path,
      line,
      column,
      source?.file,
    ]),
  ).toStrictEqual([
    ['js/array-at', 'a/main.js', 1, 42, 'a.ts'],
    ['js/array-at', 'b/main.js', 1, 42, 'b.ts'],
    ['js/array-at', 'c/main.js', 1, 32, 'c.ts'],
    ['js/array-at', 'c/main.js', 1, 42, 'c.ts'],
    ['js/array-at', 'd/main.js', 1, 42, 'd.ts'],
  ])
  expect(rebuild(options)).toStrictEqual(first)
  file('c/lib.js', 'exports.at=f')
  const changed = rebuild(options)

  expect(changed).toStrictEqual(analyze(options))
  expect(changed.findings).toHaveLength(4)
})

it('shares identical forward export names without sharing file ASTs or masking syntax errors', () => {
  const { outDir, file } = createProject()
  const parsed: string[] = []
  const visited = new Map<string, RuleFile['ast']>()
  const platform: PlatformAdapter = {
    ...wechat,
    setup(context) {
      const parse = context.parseScript

      vi.spyOn(context, 'parseScript').mockImplementation(name => {
        parsed.push(name)

        return parse?.(name)
      })

      return {
        ...wechat.setup?.(context),
        inspectKinds: ['script'],
        inspect(input) {
          visited.set(input.filename, input.ast)
        },
      }
    },
  }

  file(
    'app.js',
    ['one', 'bad', 'two', 'broken']
      .map(name => `const ${name}=require('./${name}');${name}.at(0)`)
      .join('\n'),
  )
  file('one.js', 'exports.at=f')
  file('two.js', '\uFEFFexports.at=f')
  file('bad.js', 'exports.at=(')
  file('broken.js', 'exports.at=(')

  expect(core.analyze(platform, { outDir }).findings).toMatchObject([
    { rule: 'js/array-at', file: 'app.js', line: 2, column: 32 },
    { rule: 'js/array-at', file: 'app.js', line: 4, column: 41 },
    { rule: 'parse/error', file: 'bad.js', line: 1, column: 13 },
    { rule: 'parse/error', file: 'broken.js', line: 1, column: 13 },
  ])
  expect(parsed).toStrictEqual(['one.js', 'bad.js'])
  expect(visited.get('one.js')).toBeDefined()
  expect(visited.get('two.js')).toBeDefined()
  expect(visited.get('one.js')).not.toBe(visited.get('two.js'))
})

it('invalidates each importer independently when identical excluded dependencies diverge', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = { outDir, exclude: ['z*.js'] }

  for (const name of ['a', 'b']) {
    file(`${name}.js`, `const lib=require('./z${name}');lib.at(0)`)
    file(`z${name}.js`, 'exports.at=f')
  }

  expect(rebuild(options).findings).toStrictEqual([])
  file('zb.js', 'exports.xx=f')
  const changed = rebuild(options)

  expect(changed).toStrictEqual(analyze(options))
  expect(changed.findings).toMatchObject([
    { rule: 'js/array-at', file: 'b.js', line: 1, column: 31 },
  ])
})

function trackPreloads() {
  const preloads: string[] = []
  const adapter: PlatformAdapter = {
    ...wechat,
    setup(context) {
      const parse = context.parseScript

      vi.spyOn(context, 'parseScript').mockImplementation(name => {
        preloads.push(name)

        return parse?.(name)
      })

      return wechat.setup?.(context) ?? {}
    },
  }

  return {
    adapter,
    preloads,
  }
}

it('indexes distinct forward exports during file visits and preserves diagnostic order and maps', () => {
  const { outDir, file } = createProject()
  const { adapter, preloads } = trackPreloads()

  file(
    'a.js',
    [
      "const x=require('./x'), y=require('./y'), z=require('./z')",
      'x.at(0);y.at(0);[1].at(0)',
      'z.at(0);x.flat();y.flat()',
    ].join('\n'),
  )
  file(
    'a.js.map',
    '{"version":3,"sources":["a.ts"],"names":[],"mappings":"AAAA;AACA;AACA"}',
  )
  file('x.js', `exports.at=f;${'constValue;'.repeat(1100)}`)
  file('y.js', 'Object.defineProperty(exports,"flat",{});[1].at(0)')
  file('z.js', 'exports.at=(')

  const { findings } = core.analyze(adapter, { outDir })

  expect(preloads).toStrictEqual([])
  expect(findings).toMatchObject([
    {
      rule: 'js/array-at',
      file: 'a.js',
      line: 2,
      column: 11,
      source: { file: 'a.ts', line: 2 },
    },
    { rule: 'js/array-at', file: 'a.js', line: 2, column: 21 },
    { rule: 'js/array-at', file: 'a.js', line: 3, column: 3 },
    { rule: 'js/array-flat', file: 'a.js', line: 3, column: 11 },
    { rule: 'js/array-at', file: 'y.js', line: 1, column: 46 },
    { rule: 'parse/error', file: 'z.js', line: 1, column: 13 },
  ])
})

it('keeps deferred matches out of cached reports and refreshes each side of a cyclic dependency', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const options = { outDir }

  file('a.js', "exports.flat=f;const z=require('./z');z.at(0);z.flat()")
  file('z.js', "exports.at=f;const a=require('./a');a.flat()")
  const first = rebuild(options)

  expect(first.findings).toMatchObject([
    { rule: 'js/array-flat', file: 'a.js', line: 1, column: 49 },
  ])
  expect(rebuild(options)).toStrictEqual(first)
  file('a.js', "exports.flat=f;const z=require('./z');z.at(1)")
  expect(rebuild(options).findings).toStrictEqual([])
  file('z.js', "exports.xx=f;const a=require('./a');a.flat()")
  const changed = rebuild(options)

  expect(changed).toStrictEqual(analyze(options))
  expect(changed.findings).toMatchObject([
    { rule: 'js/array-at', file: 'a.js', line: 1, column: 41 },
  ])
  expect(rebuild(options)).toStrictEqual(changed)
})

it('resolves before dispatch to custom subscribers', () => {
  const { outDir, file } = createProject()
  const { adapter, preloads } = trackPreloads()
  const offsets: number[] = []

  file('a.js', "const z=require('./z');z.at(0);[1].at(0)")
  file('z.js', 'exports.at=f')
  core.analyze(adapter, {
    outDir,
    plugins: {
      local: {
        rules: {
          watch: {
            meta: {
              name: 'watch',
              description: 'Record matches',
              category: 'quality',
              suggestion: 'Check the method.',
            },
            create() {
              return {
                matches: {
                  'js/array-at'({ offset }) {
                    offsets.push(offset)
                  },
                },
              }
            },
          },
        },
      },
    },
    rules: { 'local/watch': 'warn' },
  })
  expect(preloads).toStrictEqual(['z.js'])
  expect(offsets).toStrictEqual([35])
})

it('falls back to a single lookup for repeated calls beyond the provisional finding budget', () => {
  const { file, outDir } = createProject()
  const { adapter, preloads } = trackPreloads()

  file('a.js', `const z=require('./z');${'z.at(0);'.repeat(2100)}\n[1].at(0)`)
  file('z.js', 'exports.at=f')
  const result = core.analyze(adapter, { outDir })

  expect(result.findings).toMatchObject([
    { rule: 'js/array-at', file: 'a.js', line: 2, column: 5 },
  ])
  expect(preloads).toStrictEqual(['z.js'])
})
