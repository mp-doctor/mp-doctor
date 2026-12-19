import { defineRule } from '@mp-doctor/rule-sdk'
import { parseFile } from '@mp-doctor/rule-sdk/runtime'
import type { PlatformAdapter, RuleFile, RuleHooks } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { core, createProject, wechat } from '#testing'

const code = '/* marker */\r\n[1].at(0)'

function scan(
  hooks: RuleHooks,
  adapter: PlatformAdapter = wechat,
  names = ['app.js'],
) {
  const { file, outDir } = createProject()
  const sample = defineRule({
    meta: {
      name: 'sample',
      category: 'quality',
      description: 'Inspect script metadata',
      suggestion: 'Check the script.',
    },
    create: () => hooks,
  })

  for (const name of names) {
    file(name, code)
  }

  core.analyze(adapter, {
    outDir,
    targets: { chrome: '80' },
    plugins: { local: { rules: { sample } } },
    rules: { 'local/sample': 'error' },
  })
}

function source(file?: RuleFile) {
  return file?.ast && 'program' in file.ast ? file.ast : undefined
}

it.each(['file', 'script', 'matches', 'analyzer'] as const)(
  'exposes Yuku comments and UTF-16 positions to the %s hook',
  hook => {
    const seen: unknown[] = []
    const inspect = (file?: RuleFile) => {
      const ast = source(file)
      const statement = ast?.program.body[0]

      seen.push([
        statement?.start,
        statement?.end,
        ast?.locate(statement!.start),
        ast?.comments,
      ])
    }
    const consumers: Record<typeof hook, RuleHooks> = {
      file: { file: inspect },
      script: { script: inspect },
      matches: { matches: { 'js/array-at': (_, file) => inspect(file) } },
      analyzer: { analyzer: () => inspect },
    }

    scan(consumers[hook])
    expect(seen).toMatchObject([
      [
        code.indexOf('['),
        code.length,
        { line: 2, column: 0 },
        [{ value: ' marker ' }],
      ],
    ])
  },
)

it('shares the full tree when the platform inspects scripts', () => {
  const seen: unknown[] = []

  scan(
    {
      script(file) {
        seen.push(source(file))
      },
    },
    {
      ...wechat,
      setup() {
        return {
          inspectKinds: ['script'],
          inspect(file) {
            seen.push(source(file))
          },
        }
      },
    },
  )
  expect(seen).toHaveLength(2)
  expect(seen[0]).toBeDefined()
  expect(seen[0]).toBe(seen[1])
})

it('preserves metadata in standalone parsing and dependency lookups', () => {
  const parsed = parseFile({
    filename: 'app.js',
    code,
    size: code.length,
    kind: 'script',
    package: '',
  })
  const seen: unknown[] = []

  scan({
    analyzer({ parseScript }) {
      seen.push(parseScript?.('app.js'))

      return file => {
        seen.push(source(file))
      }
    },
  })
  expect(source(parsed)?.comments).toMatchObject([{ value: ' marker ' }])
  expect(seen).toHaveLength(2)
  expect(seen[0]).toBeDefined()
  expect(seen[0]).toBe(seen[1])
})

it('keeps UTF-16 diagnostic offsets, source maps and parser error positions', () => {
  const { file, outDir } = createProject()

  file('app.js', '\uFEFF/* marker */\r\n"😀";[1].at(0)')
  file(
    'app.js.map',
    '{"version":3,"sources":["page.ts"],"names":[],"mappings":";AACA"}',
  )
  file('bad.js', 'class A { fn(a=1) { "use strict" } }')
  const { findings } = core.analyze(wechat, {
    outDir,
    targets: { chrome: '80' },
    extends: [],
    rules: { 'js/array-at': 'warn', 'parse/error': 'error' },
  })

  expect(findings).toMatchObject([
    {
      rule: 'js/array-at',
      file: 'app.js',
      line: 2,
      column: 10,
      source: { file: 'page.ts', line: 2, column: 1 },
    },
    {
      rule: 'parse/error',
      file: 'bad.js',
      line: 1,
      column: 13,
    },
  ])
  expect(findings[1]?.feature).toContain('(1:12)')
})

function repeatedScripts(
  hook: 'file' | 'script' | 'matches' | 'analyzer' | 'platform' | 'shared',
) {
  const seen = new Set<RuleFile['ast']>()
  const inspect = (input?: RuleFile) => {
    seen.add(source(input))
  }
  const consumers: Record<typeof hook, RuleHooks> = {
    file: { file: inspect },
    script: { script: inspect },
    matches: { matches: { 'js/array-at': (_, input) => inspect(input) } },
    analyzer: { analyzer: () => inspect },
    platform: {},
    shared: {
      analyzer: () => Object.assign(inspect, { reuseScriptAst: true }),
    },
  }
  const platform: PlatformAdapter = {
    ...wechat,
    setup() {
      return {
        inspect,
      }
    },
  }

  scan(consumers[hook], hook === 'platform' ? platform : wechat, [
    'one.js',
    'two.js',
    'three.js',
  ])

  return seen
}

it.each(['file', 'script', 'matches', 'analyzer', 'platform'] as const)(
  'isolates repeated script trees observed by the %s hook',
  hook => {
    const seen = repeatedScripts(hook)

    expect(seen.has(undefined)).toBe(false)
    expect(seen.size).toBe(3)
  },
)

it('reuses a repeated script tree when every analyzer opts in', () => {
  const seen = repeatedScripts('shared')

  expect(seen.has(undefined)).toBe(false)
  expect(seen.size).toBe(2)
})
