import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createProject } from '#testing'

it('initializes a discoverable JSON project with platform-specific completions', () => {
  const { root, file, cli } = createProject()

  expect(
    cli('init', '--platform', 'mp-qq', '--out-dir', 'mp', '--json').status,
  ).toBe(0)
  const config = join(root, 'mp-doctor.config.json')
  const original = readFileSync(config, 'utf8')

  expect(JSON.parse(original)).toMatchObject({
    platform: 'mp-qq',
    outDir: 'mp',
    $schema: './mp-doctor.schema.json',
  })
  expect(cli('init').status).toBe(2)
  expect(readFileSync(config, 'utf8')).toBe(original)
  expect(
    JSON.parse(readFileSync(join(root, 'mp-doctor.schema.json'), 'utf8')),
  ).toStrictEqual(JSON.parse(cli('schema', '--platform', 'mp-qq').stdout))
  expect(JSON.parse(cli('schema', '--platform', 'mp-qq').stdout)).toMatchObject(
    {
      properties: {
        targets: { properties: { qqBaseLibrary: { type: 'string' } } },
        reportOptions: {
          properties: { includeFileSizes: { type: 'boolean' } },
        },
      },
      definitions: {
        rules: {
          properties: {
            'mp/asset-size': {
              anyOf: [
                expect.anything(),
                {
                  items: [
                    expect.anything(),
                    { properties: { maxBytes: { minimum: 1 } } },
                  ],
                },
              ],
            },
            'qq/api-version': {
              anyOf: [
                { enum: ['off', 'info', 'warn', 'error'] },
                {
                  items: [
                    expect.anything(),
                    {
                      properties: {
                        ignoreGuarded: { type: 'boolean', examples: [true] },
                      },
                    },
                  ],
                },
              ],
            },
          },
        },
      },
    },
  )
  file('app.json', '{}')
  expect(cli('validate').status).toBe(0)
  expect(cli('doctor').stdout).toContain('PASS  build')
  writeFileSync(config, '{"$schema":"local","unknown":true}')
  expect(cli('doctor', '--json').status).toBe(2)
  expect(JSON.parse(cli('doctor', '--json').stdout)).toMatchObject({
    checks: [{ name: 'config', ok: false }],
  })
})
it('keeps existing schema files and rejects invalid platforms before writing', () => {
  const { root, cli } = createProject()
  const path = join(root, 'mp-doctor.schema.json')

  writeFileSync(path, 'existing')
  expect(cli('init', '--json').status).toBe(2)
  expect(readFileSync(path, 'utf8')).toBe('existing')
  expect(existsSync(join(root, 'mp-doctor.config.json'))).toBe(false)
  expect(cli('init', '--platform', 'unknown').status).toBe(2)
  expect(cli('init', '--platform', 'mp-alipay', '--out-dir', 'mp').status).toBe(
    0,
  )
  expect(readFileSync(join(root, 'mp-doctor.config.ts'), 'utf8')).toContain(
    'mp-alipay',
  )
})
it('checks all built-in host tables and distinguishes manifest failures', () => {
  const { cli, file } = createProject()

  expect(cli('doctor', 'mp').status).toBe(1)
  file('app.json', 'invalid')
  expect(cli('doctor', 'mp').status).toBe(1)
  file('app.json', '{}')

  for (const platform of [
    'mp-weixin',
    'mp-toutiao',
    'mp-qq',
    'mp-alipay',
    'mp-baidu',
    'mp-xhs',
  ]) {
    const result = cli('doctor', 'mp', '--platform', platform, '--json')

    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({
      checks: [
        { name: 'config', ok: true },
        { name: 'build', ok: true },
        { name: 'platform', ok: true },
      ],
    })
  }
}, 15000)
it('exports repeated edges to DOT or reusable JSON without writing project reports', () => {
  const { cli, file, root } = createProject()

  file('app.js', "require('./lib');require('./lib')")
  file('lib.js', '')
  writeFileSync(
    join(root, 'mp-doctor.config.cjs'),
    "module.exports={updateBaseline:true,reports:['html']}",
  )
  const result = cli('graph', 'mp', '--json')

  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout)).toMatchObject({
    references: [
      { from: 'app.js', to: 'lib.js', kind: 'require', offset: 0 },
      { offset: 17 },
    ],
  })
  expect(existsSync(join(root, 'reports'))).toBe(false)
  expect(existsSync(join(root, 'mp-doctor.baseline.json'))).toBe(false)
  writeFileSync(join(root, 'graph.json'), result.stdout)
  writeFileSync(
    join(root, 'mp-doctor.config.cjs'),
    "throw new Error('Unexpected config')",
  )
  expect(cli('graph', '--from', 'graph.json').stdout).toContain(
    '"app.js" -> "lib.js" [label="require @17"]',
  )
  expect(cli('graph', 'mp', '--from', 'graph.json').status).toBe(2)
  expect(
    cli('graph', '--platform', 'mp-qq', '--from', 'graph.json').status,
  ).toBe(2)
  expect(cli('graph', '--from', 'graph.json', '-c', 'unused.js').status).toBe(2)
})

it('rejects arrays in place of configuration objects', () => {
  const { root, cli } = createProject()

  for (const invalid of [
    [],
    { rules: [] },
    { targets: [] },
    { reportOptions: [] },
    { reportOptions: { prompt: [] } },
    { plugins: [] },
  ]) {
    writeFileSync(join(root, 'mp-doctor.config.json'), JSON.stringify(invalid))
    expect(cli('validate').status).toBe(2)
  }
})

it('counts only enabled global and file-specific rules in doctor', () => {
  const { root, file, cli } = createProject()

  file('app.json', '{}')
  writeFileSync(
    join(root, 'mp-doctor.config.json'),
    JSON.stringify({
      extends: [],
      rules: {
        'js/no-intl': 'off',
        'mp/asset-size': ['off', { maxBytes: 5 }],
        'js/document': 'warn',
      },
      overrides: [
        {
          files: ['app.js'],
          rules: { 'js/document': 'error', 'js/no-bigint': 'warn' },
        },
      ],
    }),
  )
  expect(cli('doctor', 'mp').stdout).toContain('2 active rules')
})
