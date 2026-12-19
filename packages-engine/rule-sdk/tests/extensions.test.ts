import { definePlugin, definePreset, defineRule } from '@mp-doctor/rule-sdk'
import { createRuleTester } from '@mp-doctor/rule-sdk/testing'
import { expect, it } from 'vitest'
import { createProject, analyze, astType } from '#testing'

const marker = defineRule({
  meta: {
    name: 'marker',
    category: 'quality',
    description: 'Marker',
    suggestion: 'Remove the marker.',
    messages: { found: 'Found {{marker}}' },
  },
  defaultOptions: { marker: 'DEBUG', report: true },
  validateOptions(value) {
    return (
      typeof value === 'object' &&
      value !== null &&
      'marker' in value &&
      typeof value.marker === 'string'
    )
  },
  create({ options, report }) {
    return {
      script(file) {
        const offset = file.code.indexOf(options.marker)

        if (options.report && offset >= 0) {
          report({
            offset,
            messageId: 'found',
            data: { marker: options.marker },
          })
        }
      },
    }
  },
})
const local = definePlugin({
  rules: { marker },
  presets: {
    recommended: definePreset({
      rules: { 'local/marker': ['warn', { marker: 'TODO' }] },
    }),
  },
})

it('applies presets in order and preserves options on severity-only overrides', () => {
  const { outDir, file } = createProject()

  file('app.js', 'Intl.x;\n  TODO()')
  const config = { outDir, plugins: { local }, extends: ['local/recommended'] }

  expect(analyze(config).findings).toMatchObject([
    {
      rule: 'local/marker',
      feature: 'Found TODO',
      messageId: 'found',
      line: 2,
      column: 3,
      severity: 'warn',
    },
  ])
  expect(
    analyze({ ...config, rules: { 'local/marker': 'error' } }).failed,
  ).toBe(true)
  expect(
    analyze({
      ...config,
      rules: { 'local/marker': ['warn', { marker: 'TODO', report: false }] },
    }).findings,
  ).toHaveLength(0)
  expect(analyze({ ...config, extends: [] }).findings).toHaveLength(0)
  expect(analyze({ outDir, extends: ['strict', 'recommended'] }).failed).toBe(
    false,
  )
  expect(analyze({ outDir, extends: ['recommended', 'strict'] }).failed).toBe(
    true,
  )
  expect(() =>
    analyze({
      ...config,
      rules: { 'local/marker': ['error', { marker: 12 }] },
    }),
  ).toThrow('local/marker')
  expect(() => analyze({ outDir, extends: ['local/recommended'] })).toThrow(
    'Unknown preset',
  )
})

it('checks offsets, message IDs, and rule options with the SDK tester', () => {
  const tester = createRuleTester()

  tester.run('marker', marker, {
    valid: [
      { filename: 'app.js', code: 'App({})' },
      { filename: 'app.js', code: 'DEBUG()', options: { report: false } },
    ],
    invalid: [
      {
        filename: 'app.js',
        code: '\uFEFF"😀";\r\n  DEBUG()',
        errors: [{ line: 2, column: 3, messageId: 'found' }],
      },
    ],
  })
  expect(() =>
    tester.run('marker', marker, {
      valid: [{ filename: 'a.js', code: 'DEBUG()' }],
      invalid: [],
    }),
  ).toThrow('a.js')
})

it('reuses script and style syntax trees, creates hooks per scan, and skips disabled rules', () => {
  const { outDir, file } = createProject()

  file('a.js', 'App({})')
  file('b.css', 'a{}')
  file('c.json', '{}')
  file('d.wxml', '<view/>')
  file('e.png', 'abc')
  const events: string[] = []
  const hooks = defineRule({
    meta: marker.meta,
    create() {
      let count = 0

      return {
        start() {
          events.push('start')
        },
        file() {
          count++
        },
        script(f) {
          events.push(String(astType(f)))
        },
        style(f) {
          events.push(String(astType(f)))
        },
        template(f) {
          events.push(f.filename)
        },
        json(f) {
          events.push(f.filename)
        },
        asset(f) {
          events.push(String(f.size))
        },
        end() {
          events.push(String(count))
        },
      }
    },
  })
  const plugins = { local: { rules: { hooks } } }

  analyze({ outDir, plugins, rules: { 'local/hooks': 'off' } })
  expect(events).toHaveLength(0)

  for (let i = 0; i < 2; i++) {
    analyze({ outDir, plugins, rules: { 'local/hooks': 'warn' } })
    expect(events.splice(0)).toStrictEqual([
      'start',
      'Program',
      'root',
      'c.json',
      'd.wxml',
      '3',
      '5',
    ])
  }
})

it('checks explicit project offsets and related locations against in-memory files', () => {
  const sample = defineRule({
    meta: marker.meta,
    create({ report }) {
      return {
        end() {
          report({
            file: 'main.js',
            offset: 2,
            relatedLocations: [
              { file: 'lib.js', offset: 3, message: 'Target' },
            ],
          })
        },
      }
    },
  })
  const test = {
    filename: 'main.js',
    code: '\uFEFF\r\nx',
    files: { 'lib.js': '😀\nx' },
  }
  const run = (files: Record<string, string>) =>
    createRuleTester().run('sample', sample, {
      valid: [],
      invalid: [
        {
          ...test,
          files,
          errors: [
            {
              file: 'main.js',
              line: 2,
              column: 1,
              relatedLocations: [
                { file: 'lib.js', line: 2, column: 1, message: 'Target' },
              ],
            },
          ],
        },
      ],
    })

  run(test.files)
  expect(() => run({})).toThrow(/Unknown diagnostic file/)
  expect(() => run({ 'lib.js': 'x' })).toThrow(/out-of-bounds/i)
})

it('rejects missing project paths, invalid asset offsets and redirected file reports', () => {
  const { outDir, file } = createProject()

  file('app.js', 'x')
  file('icon.png', 'bytes')

  function scan(
    target: string,
    offset: number,
    hook: 'script' | 'end' = 'end',
  ) {
    const sample = defineRule({
      meta: marker.meta,
      create({ report }) {
        const check = () => report({ file: target, offset })

        return {
          [hook]: check,
        }
      },
    })

    return analyze({
      outDir,
      extends: [],
      plugins: { test: { rules: { sample } } },
      rules: { 'test/sample': 'warn' },
    }).findings
  }

  expect(() => scan('../app.js', 0)).toThrow(/Unknown diagnostic file/)
  expect(() => scan('icon.png', 1)).toThrow(/out-of-bounds/i)
  expect(() => scan('icon.png', 0, 'script')).toThrow(/cannot redirect/)
  expect(scan('app.js', 1)).toMatchObject([
    { rule: 'test/sample', file: 'app.js', line: 1, column: 2 },
  ])
})
