import { defineRule } from '@mp-doctor/rule-sdk'
import { createRuleTester } from '@mp-doctor/rule-sdk/testing'
import type { MpDoctorOptions, RuleDefinition } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { createProject, core, wechat } from '#testing'

const meta = {
  name: 'sample',
  description: 'Test marker',
  category: 'quality',
  suggestion: 'Remove the marker.',
}

function localRule(sample: RuleDefinition): MpDoctorOptions {
  return {
    plugins: { local: { rules: { sample } } },
    extends: [],
    rules: { 'local/sample': 'error' },
  }
}

it.each(['start', 'file', 'script', 'end'])(
  'rejects async %s hooks and prevents late reports from changing the results',
  async hook => {
    const { file, outDir } = createProject()

    file('app.js', 'App({})')
    const rule = defineRule({
      meta,
      create({ report }) {
        return {
          async [hook]() {
            await Promise.resolve()
            report({ offset: 0 })

            throw new Error('Async failure')
          },
        }
      },
    })

    expect(() => core.analyze(wechat, { outDir, ...localRule(rule) })).toThrow(
      /local\/sample.*must run synchronously/,
    )
    expect(() =>
      createRuleTester().run('sample', rule, {
        valid: [{ filename: 'app.js', code: 'App({})' }],
        invalid: [],
      }),
    ).toThrow(/test\/sample.*must run synchronously/)
    await Promise.resolve()
  },
)

it('checks raw text after parse failures and applies filters and default descriptions in tests and scans', () => {
  const { file, outDir } = createProject()
  const rule = defineRule({
    meta,
    shouldReport(_, guarded) {
      return !guarded
    },
    create({ report }) {
      return {
        script({ ast }) {
          report({ offset: 2, guarded: ast !== undefined })
        },
      }
    },
  })
  const valid = { filename: 'good.js', code: 'App({})' }
  const invalid = { filename: 'bad.js', code: ' \nconst =' }
  const match = { line: 2, column: 1, feature: meta.description }

  file(valid.filename, valid.code)
  file(invalid.filename, invalid.code)
  createRuleTester().run('sample', rule, {
    valid: [valid],
    invalid: [{ ...invalid, errors: [match] }],
  })
  expect(
    core.analyze(wechat, { outDir, ...localRule(rule) }).findings,
  ).toMatchObject([{ rule: 'local/sample', file: invalid.filename, ...match }])
})

it.each(['recommended', 'compatibility'])(
  'aborts the scan on platform or shared rule errors with the %s preset',
  preset => {
    const { file, outDir } = createProject()
    const options = { outDir, extends: [preset] }

    file('app.js', 'wx.getWindowInfo()')
    const platform = {
      ...wechat,
      setup() {
        return {
          inspect() {
            throw new Error('Platform error')
          },
        }
      },
    }

    expect(() => core.analyze(platform, options)).toThrow(/Platform error/)
    expect(() =>
      core.analyze(
        {
          ...wechat,
          rules: {
            'wechat/api-version': {
              meta: { ...meta, category: 'compatibility' },
              shouldReport() {
                throw new Error('Rule error')
              },
            },
          },
        },
        options,
      ),
    ).toThrow(/Rule error/)
  },
)

it('rejects undeclared options in scans and tests while accepting rules with only defaults or a validator', () => {
  const rule = defineRule({ meta, create: () => ({}) })
  const test = { filename: 'app.js', code: '', options: { extra: 1 } }

  expect(() =>
    core.resolveConfig(wechat, {
      rules: { 'wechat/no-local-webp': ['warn', test.options] },
    }),
  ).toThrow('wechat/no-local-webp')
  expect(() =>
    core.resolveConfig(wechat, {
      ...localRule(rule),
      rules: { 'local/sample': ['error', {}] },
    }),
  ).toThrow('local/sample')
  expect(() =>
    createRuleTester().run('sample', rule, {
      valid: [test],
      invalid: [],
    }),
  ).toThrow('does not accept options')

  for (const sample of [
    { ...rule, defaultOptions: { extra: 0 } },
    { ...rule, validateOptions: (value: unknown) => value === test.options },
  ]) {
    createRuleTester().run('sample', sample, { valid: [test], invalid: [] })
    expect(() =>
      core.resolveConfig(wechat, {
        ...localRule(sample),
        rules: { 'local/sample': ['error', test.options] },
      }),
    ).not.toThrow()
  }
})

it('reports invalid manifest structures and selectors as file-specific parse errors', () => {
  const { file, outDir } = createProject()

  file('app.json', '{"pages":1}')
  file('project.config.json', '{"setting":1}')
  file('a.css', 'a:bad) {}')
  expect(core.analyze(wechat, { outDir }).findings).toMatchObject([
    { file: 'a.css', rule: 'parse/error', line: 1, column: 1 },
    { file: 'app.json', rule: 'parse/error', line: 1, column: 10 },
    { file: 'project.config.json', rule: 'parse/error', line: 1, column: 12 },
  ])
})

it('rejects saved report callbacks after a scan to keep findings and totals consistent', () => {
  const { outDir, file } = createProject()
  let late: (() => void) | undefined
  const sample = defineRule({
    meta,
    create({ report }) {
      return {
        start() {
          report({ offset: 0 })
        },
        file() {
          late = () => report({ offset: 0 })
        },
        end() {
          report({ offset: 0 })
        },
      }
    },
  })

  file('app.js', 'App({})')
  const result = core.analyze(wechat, { outDir, ...localRule(sample) })

  expect(() => late?.()).toThrow('synchronous hook')
  expect(result.findings).toMatchObject([
    { rule: 'local/sample', file: '.', line: 1, column: 1 },
    { rule: 'local/sample', file: '.', line: 1, column: 1 },
  ])
  expect(result.summary.error).toBe(2)
})

it('checks default keys and types without a validator and rejects invalid downgrade scopes', () => {
  const sample = defineRule({
    meta,
    defaultOptions: { enabled: true, limits: { min: 1, max: 10 } },
    create: () => ({}),
  })

  for (const options of [
    { enabled: 'true' },
    { other: true },
    { limits: { min: 3 } },
    null,
  ]) {
    expect(() =>
      core.resolveConfig(wechat, {
        ...localRule(sample),
        rules: { 'local/sample': ['warn', options] },
      }),
    ).toThrow('local/sample')
    expect(() =>
      createRuleTester().run('sample', sample, {
        valid: [{ filename: 'app.js', code: '', options }],
        invalid: [],
      }),
    ).toThrow('Invalid rule options')
  }

  expect(() =>
    core.resolveConfig(wechat, {
      ...localRule(sample),
      autoDowngrade: ['local/missing'],
    }),
  ).toThrow('local/missing')
})

it('rejects asynchronous results from platforms and untyped plugins', () => {
  const { outDir, file } = createProject()

  file('app.js', 'App({})')
  const platform = {
    ...wechat,
    setup() {
      return {
        async inspect() {
          throw new Error('Async check failed')
        },
      }
    },
  }
  const asyncFactory = {
    meta,
    async create() {
      return {}
    },
  }
  const asyncValidator = {
    meta,
    create: () => ({}),
    async validateOptions() {
      return true
    },
  }

  expect(() => core.analyze(platform, { outDir })).toThrow(
    /mp-weixin.*app.js.*inspect.*must run synchronously/,
  )
  expect(() =>
    // @ts-expect-error Simulate an untyped plugin that creates hooks asynchronously.
    core.analyze(wechat, { outDir, ...localRule(asyncFactory) }),
  ).toThrow(/local\/sample.*create.*must run synchronously/)
  expect(() =>
    // @ts-expect-error Simulate an untyped plugin that validates options asynchronously.
    core.resolveConfig(wechat, localRule(asyncValidator)),
  ).toThrow(/local\/sample.*validateOptions.*must run synchronously/)
})

it('rejects late matches from shared analyzers after file processing ends', () => {
  const { file, outDir } = createProject()
  let late: (() => void) | undefined
  const rule = defineRule({
    meta,
    create({ report }) {
      return {
        analyzer() {
          return (_, emit) => {
            late = () => emit('local/event', 0)
          }
        },
        matches: { 'local/event': report },
      }
    },
  })

  file('a.js', 'App({})')
  const result = core.analyze(wechat, { outDir, ...localRule(rule) })

  expect(() => late?.()).toThrow('synchronous hook')
  expect(result.findings).toStrictEqual([])
})

it('runs text, parse error, file, and subpackage hooks in order after parse failures and filters each match once', () => {
  const { file, outDir } = createProject()
  const events: string[] = []
  const rule = defineRule({
    meta,
    shouldReport() {
      events.push('filter')

      return true
    },
    create({ report }) {
      return {
        beforeFile() {
          events.push('beforeFile')
        },
        matches: {
          'parse/error'(match) {
            events.push('parse')
            report(match)
          },
        },
        script() {
          events.push('script')
        },
        package({ size }) {
          events.push(`package ${size}`)
        },
        end() {
          events.push('end')
        },
      }
    },
  })

  file('a.js', '(')
  const result = core.analyze(wechat, { outDir, ...localRule(rule) })

  expect(result.findings).toMatchObject([
    { rule: 'local/sample', file: 'a.js', line: 1, column: 2 },
  ])
  expect(events).toStrictEqual([
    'beforeFile',
    'parse',
    'filter',
    'script',
    'package 1',
    'end',
  ])
})
