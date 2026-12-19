import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { stripAnsi } from 'consola/utils'
import { expect, it, onTestFinished, vi } from 'vitest'
import { createProject } from '#testing'
import { version } from '../package.json'

it('skips CLI config loading for help and version output', () => {
  const { root, cli } = createProject()

  writeFileSync(
    join(root, 'mp-doctor.config.ts'),
    'throw new Error("Config error")',
  )
  const help = cli('-h')

  expect(help.status).toBe(0)
  expect(help.stdout).not.toMatch(/\p{Script=Han}/u)
  expect(help.stdout).toContain('--update-baseline')
  expect(help.stdout).toContain('dist/build/mp-weixin')
  expect(cli('--version')).toMatchObject({ status: 0, stdout: `${version}\n` })
  const invalid = cli()

  expect(invalid.status).toBe(2)
  expect(invalid.stderr).toContain('Config error')
})

it('prefers the specified CLI config, preserves version strings, and merges repeated report flags', () => {
  const { root, file, cli } = createProject()

  file('app.js', 'App({})')
  writeFileSync(
    join(root, 'mp-doctor.config.ts'),
    'throw new Error("Default config")',
  )
  writeFileSync(
    join(root, 'custom.cjs'),
    "module.exports = {outDir:'mp', reportDir:'custom', targets:{ios:'14',wechatBaseLibrary:'2.30.0'}}",
  )

  const result = cli(
    '-c',
    'custom.cjs',
    '--ios=15.10',
    '--chrome',
    '80',
    '-r',
    'json,html',
    '--report',
    'console',
  )

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('mp-weixin')
  expect(readFileSync(join(root, 'custom/index.html'), 'utf8')).toContain(
    'mp-weixin',
  )
  expect(
    JSON.parse(readFileSync(join(root, 'custom/report.json'), 'utf8')),
  ).toMatchObject({
    targets: { ios: '15.10', chrome: '80', wechatBaseLibrary: '2.30.0' },
  })
})

it('rejects missing CLI configs, unknown flags, missing values, and extra build directories', () => {
  const { file, cli } = createProject()

  file('app.js', 'App({})')
  const missing = cli('mp', '--config', 'missing.ts')

  expect(missing.status).toBe(2)
  expect(missing.stderr).toContain('Config file not found: missing.ts')
  expect(missing.stdout).toBe('')
  expect(cli('mp', '--unknown').status).toBe(2)
  expect(cli('mp', '--ios').status).toBe(2)
  expect(cli('mp', 'extra').status).toBe(2)
})

it('accepts boolean flags and a double hyphen before the build directory', () => {
  const { file, cli } = createProject()

  file('app.js', 'App({})')
  expect(cli('--update-baseline', 'mp').status).toBe(0)
  expect(cli('--', 'mp').status).toBe(0)
})

it('loads TypeScript CLI configs and writes escaped HTML and JSON', () => {
  const { root, file, cli } = createProject()

  file('app.js', 'Intl.x("</script><img src=x>")')
  writeFileSync(
    join(root, 'mp-doctor.config.ts'),
    "export default {rules:{'js/no-intl':'error'}} as const",
  )
  const result = cli('mp', '--report', 'html,json')

  expect(result.status).toBe(1)
  const dir = join(root, 'reports/mp-doctor')
  const html = readFileSync(join(dir, 'index.html'), 'utf8')

  expect(html).not.toContain('</script><img')
  expect(html).toContain('<html lang="en">')
  expect(html).toContain('js/no-intl')
  expect(
    JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')),
  ).toMatchObject({ failed: true, summary: { error: 1 } })
  expect(cli('mp', '--fail-on', 'never').status).toBe(0)
  expect(cli('absent').status).toBe(2)
  expect(cli('mp', '--report', 'xml').status).toBe(2)
}, 15000)

it('writes SARIF with source and build locations, unique rules, and baseline status', () => {
  const { root, file, cli } = createProject()

  file('a #.js', '[1].at(0);[2].at(0);')
  file(
    'a #.js.map',
    JSON.stringify({
      version: 3,
      names: [],
      sources: ['../src/a b.ts'],
      mappings: 'AACA',
    }),
  )
  const args = [
    'mp',
    '--browserslist',
    'chrome 80',
    '--report',
    'sarif',
    '--fail-on',
    'warn',
  ]

  expect(cli(...args, '--update-baseline').status).toBe(0)
  file('b.js', '[3].at(0);')
  expect(cli(...args, '--baseline', 'mp-doctor.baseline.json').status).toBe(1)
  const data: unknown = JSON.parse(
    readFileSync(join(root, 'reports/mp-doctor/report.sarif'), 'utf8'),
  )

  expect(data).toMatchObject({
    version: '2.1.0',
    runs: [
      {
        tool: { driver: { name: 'mp-doctor', rules: [{ id: 'js/array-at' }] } },
        results: [
          {
            level: 'warning',
            ruleId: 'js/array-at',
            baselineState: 'unchanged',
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: 'src/a%20b.ts' },
                  region: { startLine: 2, startColumn: 1 },
                },
              },
            ],
            relatedLocations: [
              {
                message: { text: 'Build artifact' },
                physicalLocation: {
                  artifactLocation: { uri: 'mp/a%20%23.js' },
                },
              },
            ],
          },
          { baselineState: 'unchanged' },
          { baselineState: 'new', properties: { phase: 'module' } },
        ],
      },
    ],
  })
}, 15000)

it('colors only terminal reports and defaults to plain text when redirected', () => {
  const { root, file, cli } = createProject()

  onTestFinished(() => {
    vi.unstubAllEnvs()
  })
  vi.stubEnv('NO_COLOR', undefined)
  vi.stubEnv('FORCE_COLOR', undefined)
  file('app.js', 'Intl.x();wx.getWindowInfo()')
  writeFileSync(
    join(root, 'mp-doctor.config.ts'),
    "export default {rules:{'js/no-intl':'error'}}",
  )
  const args = ['mp', '--wechat', '2.9.0']
  const plain = cli(...args)
  const colored = cli(...args, '--color', '-r', 'console,json,html,sarif')

  expect(colored.status).toBe(1)
  expect(plain.stdout).toContain('1 occurrence in 1 file')
  expect(plain.stdout).not.toMatch(/\p{Script=Han}/u)
  expect(colored.stdout).toContain('\u001B[31merror')
  expect(colored.stdout).toContain('\u001B[33mwarn')
  expect(colored.stdout).toContain('\u001B[36mapp.js:')
  expect(colored.stdout).toContain('Errors \u001B[31m1')
  expect(stripAnsi(colored.stdout)).toBe(plain.stdout)

  for (const name of ['report.json', 'index.html', 'report.sarif']) {
    const content = readFileSync(join(root, 'reports/mp-doctor', name), 'utf8')

    expect(content).not.toMatch(/\p{Script=Han}/u)
    expect(content).not.toContain('\u001B')
    expect(content).not.toContain('\\u001b')
  }

  vi.stubEnv('FORCE_COLOR', '1')
  expect(cli(...args).stdout).toBe(colored.stdout)
  expect(cli(...args, '--no-color').stdout).toBe(plain.stdout)
  vi.stubEnv('FORCE_COLOR', undefined)
  vi.stubEnv('NO_COLOR', '1')
  expect(cli(...args, '--color').stdout).toBe(plain.stdout)
})

it('scans WeChat output by default and groups findings by feature with new locations first', () => {
  const { root, cli } = createProject()
  const dir = join(root, 'dist/build/mp-weixin')

  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'a.js'), 'wx.getWindowInfo(); wx.getWindowInfo()')
  expect(cli('--update-baseline').status).toBe(0)
  writeFileSync(join(dir, 'b.js'), 'wx.getWindowInfo()')
  const result = cli(
    '--baseline',
    'mp-doctor.baseline.json',
    '--wechat',
    '2.9.0',
    '--fail-on',
    'warn',
  )

  expect(result.status).toBe(1)
  expect(stripAnsi(result.stdout)).toMatch(
    /wx\.getWindowInfo\s+3 occurrences in 2 files\s+b\.js:1:4/,
  )
  expect(stripAnsi(result.stdout)).toMatch(/New 1\s+Existing 2/)
}, 15000)

it('queries rules and config without a build and uses local SDK types and versions in prompts', () => {
  const { root, cli } = createProject()

  expect(cli('rules', 'js/no-intl').stdout).toContain('Intl')
  expect(cli('rules', 'js/missing').status).toBe(2)
  expect(cli('presets').stdout).toContain('recommended')
  expect(cli('validate')).toMatchObject({
    status: 0,
    stdout: 'Configuration is valid\n',
  })
  expect(JSON.parse(cli('print-config').stdout)).toMatchObject({
    platform: 'mp-weixin',
    rules: { 'js/no-intl': 'warn' },
  })
  const prompt = cli(
    'prompt',
    'rule',
    '--name',
    'no-test',
    '--description',
    'Check for debug markers',
  )

  expect(prompt.stdout).toContain('Check for debug markers')
  expect(prompt.stdout).toContain('PluginRuleContext')
  expect(prompt.stdout).toContain(version)
  expect(cli('prompt', 'plugin', '--output', 'prompts/plugin.md').status).toBe(
    0,
  )
  expect(readFileSync(join(root, 'prompts/plugin.md'), 'utf8')).toContain(
    'definePlugin',
  )
  expect(cli('init').status).toBe(0)
  expect(cli('init').status).toBe(2)
}, 15000)

it('preserves rule selection and exit status when reloading print-config output', () => {
  const { root, file, cli } = createProject()
  const path = join(root, 'mp-doctor.config.mjs')

  file('app.js', 'Intl.x; wx.getWindowInfo()')
  writeFileSync(
    path,
    `export default {
    outDir: 'mp',
    extends: ['wechat/recommended'],
    targets: { wechatBaseLibrary: '3.0.0' },
    failOn: 'warn',
  }`,
  )
  const original = cli()
  const printed = cli('print-config')

  expect(original.status).toBe(0)
  expect(printed.status).toBe(0)
  const config: unknown = JSON.parse(printed.stdout)

  expect(config).toMatchObject({ extends: [] })
  expect(config).toHaveProperty(
    'autoDowngrade',
    expect.arrayContaining(['wechat/api-version']),
  )
  writeFileSync(path, `export default ${printed.stdout}`)
  const replay = cli()

  expect(replay.status).toBe(original.status)
  expect(replay.stdout).toBe(original.stdout)
  writeFileSync(
    path,
    `export default {rules: {'wechat/no-local-webp': ['warn', { invalid: true }]}}`,
  )
  const invalid = cli('validate')

  expect(invalid.status).toBe(2)
  expect(invalid.stderr).toContain('wechat/no-local-webp')
})

it('lists configured adapters, explains rules and accepts named targets without losing precision', () => {
  const { root, file, cli } = createProject()

  file('app.js', 'App({})')
  writeFileSync(
    join(root, 'mp-doctor.config.mjs'),
    `export default {
    platform:'demo', platforms:[{ name:'demo',defaultOutDir:'mp',target:'demoBaseLibrary' }],
    reportOptions:{minSeverity:'warn'}
  }`,
  )
  expect(JSON.parse(cli('platforms', '--json').stdout)).toContainEqual({
    name: 'demo',
    defaultOutDir: 'mp',
    target: 'demoBaseLibrary',
    selected: true,
  })
  expect(cli('platforms').stdout).toContain('mp-toutiao')
  expect(cli('explain', 'mp/large-script').stdout).toContain(
    'Example: { rules: { "mp/large-script": ["warn",{"maxBytes":512000}]',
  )
  expect(cli('explain', 'missing/rule').status).toBe(2)
  expect(
    cli('--target', 'demoBaseLibrary=1.10', '--target=ios=15.10', '-r', 'json')
      .status,
  ).toBe(0)
  const report = join(root, 'reports/mp-doctor/report.json')

  expect(JSON.parse(readFileSync(report, 'utf8'))).toMatchObject({
    targets: { ios: '15.10', demoBaseLibrary: '1.10' },
  })
  expect(cli('--target', 'bad').status).toBe(2)
  expect(cli('--target', 'wechatBaseLibrary=1.2').status).toBe(2)
})

it('reports budgets and repeated assets without writing a baseline or configured reports', () => {
  const { root, file, cli } = createProject()

  file('a.png', 'abc')
  file('b.png', 'abc')
  writeFileSync(
    join(root, 'mp-doctor.config.mjs'),
    `export default {
    updateBaseline:true, reports:['json'], maxPackageBytes:5,
    rules:{ 'wechat/total-package-size':['error',{maxBytes:4}] }
  }`,
  )
  const result = cli('size', 'mp')

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('Total  6 B / 4 B (over budget)')
  expect(result.stdout).toContain('Main package  6 B / 5 B')
  expect(result.stdout).toContain('3 B  a.png, b.png')
  expect(result.stdout).toContain('3 B (total)  Merge identical assets')
  expect(JSON.parse(cli('size', 'mp', '--json').stdout)).toMatchObject({
    packages: { '': 6 },
    sizeAnalysis: {
      totalBytes: 6,
      duplicateBytes: 3,
      largestFiles: [{ file: 'a.png' }, { file: 'b.png' }],
    },
  })
  expect(existsSync(join(root, 'mp-doctor.baseline.json'))).toBe(false)
  expect(existsSync(join(root, 'reports/mp-doctor/report.json'))).toBe(false)
})

it('filters existing baseline findings without changing totals or hiding new risks', () => {
  const { root, file, cli } = createProject()

  file('a.js', 'Intl.x')
  expect(cli('mp', '--update-baseline').status).toBe(0)
  file('b.js', 'Intl.y')
  const result = cli(
    '--new-only',
    'mp',
    '--baseline',
    'mp-doctor.baseline.json',
    '-r',
    'json',
  )

  expect(result.status).toBe(0)
  expect(
    JSON.parse(
      readFileSync(join(root, 'reports/mp-doctor/report.json'), 'utf8'),
    ),
  ).toMatchObject({
    summary: { existing: 1, new: 1 },
    findings: [{ file: 'b.js', existing: false }],
  })
})

it('prints the same dependency ranking for size and size --json', () => {
  const { file, cli } = createProject()

  file('miniprogram_npm/demo/index.js', 'abc')
  file('miniprogram_npm/@team/ui/a.png', 'abcde')
  expect(cli('size', 'mp').stdout).toContain(
    'Dependencies by size\n  5 B  @team/ui\n  3 B  demo',
  )
  expect(JSON.parse(cli('size', 'mp', '--json').stdout)).toMatchObject({
    sizeAnalysis: {
      dependencies: [
        { name: '@team/ui', bytes: 5 },
        { name: 'demo', bytes: 3 },
      ],
    },
  })
})

it('shows the same destination budget and status in text and JSON size reports', () => {
  const { root, file, cli } = createProject()

  file('app.json', '{"subPackages":[{"root":"shop","pages":["index"]}]}')
  file('shop/index.js', "require('../lib')")
  file('lib.js', 'abc')
  writeFileSync(
    join(root, 'mp-doctor.config.mjs'),
    "export default {rules:{'wechat/package-size':['error',{maxBytes:19}]}}",
  )
  const args = ['size', 'mp', '--include-references']
  const result = cli(...args)

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('[blocked] 3 B (main)')
  expect(result.stdout).toContain('shop 17 B → 20 B / 19 B (1 B over budget)')
  expect(JSON.parse(cli(...args, '--json').stdout)).toMatchObject({
    sizeAnalysis: {
      recommendations: [
        {
          status: 'blocked',
          projection: { target: { before: 17, after: 20, excessBytes: 1 } },
        },
      ],
    },
  })
})

it('preserves file policies on config round trips and reports unused ignores', () => {
  const { root, file, cli } = createProject()

  file('app.js', 'Intl.x')
  const path = join(root, 'mp-doctor.config.mjs')
  const policies = {
    overrides: [{ files: ['*.js'], rules: { 'js/no-intl': 'error' } }],
    ignores: [
      {
        files: ['**/*.js'],
        rules: ['js/no-intl', 'js/no-bigint'],
        reason: 'Migration',
      },
    ],
  }

  writeFileSync(
    path,
    `export default ${JSON.stringify({ outDir: 'mp', extends: [], ...policies })}`,
  )
  const printed = cli('print-config')

  expect(JSON.parse(printed.stdout)).toMatchObject(policies)
  writeFileSync(path, `export default ${printed.stdout}`)
  const output = cli()

  expect(output.status).toBe(0)
  expect(output.stdout).toContain('Ignored 1')
  expect(output.stdout).toContain('unused · js/no-bigint')
  expect(output.stdout).toContain('Migration')
})

it('uses the volume case rules for existing directories and new report files', () => {
  const { root, outDir, file, cli } = createProject()

  file('app.js', 'App({})')
  const distinct = !existsSync(join(root, 'MP'))
  const args = ['mp', '--report', 'json', '--report-dir']
  const save = cli(
    ...args,
    'results',
    '--baseline',
    'Results/Report.json',
    '--update-baseline',
  )
  const alias = cli(...args, 'MP')

  expect(save.status === 0).toBe(distinct)
  expect(alias.status === 0).toBe(distinct)
  expect(existsSync(join(root, 'results/report.json'))).toBe(distinct)
  expect(existsSync(join(root, 'Results/Report.json'))).toBe(distinct)
  expect(existsSync(join(root, 'MP/report.json'))).toBe(distinct)
  expect(existsSync(join(outDir, 'report.json'))).toBe(false)
})
