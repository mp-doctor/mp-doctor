import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { analyze as inspect, resolvePlatform } from '@mp-doctor/core'
import { wechat } from '@mp-doctor/platform-wechat'
import { createMpDoctor } from '@mp-doctor/unplugin'
import { build } from 'esbuild'
import { analyze, defineConfig, platforms, resolveConfig, run } from 'mp-doctor'
import doctor from 'mp-doctor/esbuild'
import { expect, it } from 'vitest'
import { createProject } from '#testing'
import { demo } from './demo-platform'

const fixture = new URL('./demo-platform.ts', import.meta.url).href
const registration = { platforms: [demo], platform: 'demo' }

it('isolates registries per call, accepts single adapters, and rejects duplicate, unknown, or mismatched platforms', () => {
  const { root, file } = createProject()

  file('app.demo', 'demo.ping()')
  expect(resolvePlatform([demo, wechat])).toBe(demo)
  expect(resolvePlatform(wechat, registration)).toBe(demo)
  expect(inspect(demo, { root })).toStrictEqual(
    analyze({ root, ...registration }),
  )
  expect(resolveConfig({ platforms: [demo] }).adapter).toBe(wechat)
  const { adapter, config } = resolveConfig({ ...registration, root })

  expect(adapter).toBe(demo)
  expect(config).not.toHaveProperty('platforms')
  expect(analyze({ ...config, platforms: [demo] })).toStrictEqual(
    analyze({ root, ...registration }),
  )
  expect(() =>
    resolveConfig({ ...registration, platforms: [{ ...demo, rules: {} }] }),
  ).toThrow('no registered host rule demo/api')
  expect(() => resolveConfig({ platform: 'demo' })).toThrow(
    'Unknown platform demo',
  )
  expect(() => resolveConfig({ platforms: [demo, demo] })).toThrow(
    'Duplicate platform demo',
  )
  expect(() => resolveConfig({ platforms: [wechat] })).toThrow(
    'Duplicate platform mp-weixin',
  )
  expect(() => resolveConfig({ platforms: [{ ...demo, name: '' }] })).toThrow(
    /Invalid/,
  )
  expect(() =>
    resolveConfig({ ...registration, targets: { wechatBaseLibrary: '3' } }),
  ).toThrow('Unknown target wechatBaseLibrary')
  expect(() =>
    resolveConfig({
      ...registration,
      rules: { 'wechat/api-version': 'error' },
    }),
  ).toThrow('Unknown rule wechat/api-version')
  expect(() =>
    resolveConfig({ ...registration, extends: ['wechat/recommended'] }),
  ).toThrow('Unknown preset')
})

it('reports consistent platform findings and failure status across the CLI, Node.js, and build plugins', async () => {
  const { root, file, cli } = createProject()
  const options = defineConfig({
    ...registration,
    root,
    targets: { demoBaseLibrary: '2.0' },
    extends: ['demo/recommended'],
    reports: ['json'],
  })

  file('a.demo', 'demo.ping(); wx.getWindowInfo()')
  file('b.tpl', '\n  !')
  file('c.tpl', 'ok')
  file('d.wxs', 'demo.ping()')
  file('e.webp', 'data')
  await expect(
    build({
      absWorkingDir: root,
      stdin: { contents: 'App({})' },
      logLevel: 'silent',
      outfile: 'mp/app.js',
      plugins: [doctor({ ...options, reportDir: 'plugin' })],
    }),
  ).rejects.toThrow('Failure threshold reached')

  const report = analyze(options)

  expect(report).toMatchObject({
    failed: true,
    platform: 'demo',
    targets: { demoBaseLibrary: '2.0' },
    summary: { error: 1, warn: 1 },
    findings: [
      {
        rule: 'demo/api',
        status: 'unsupported',
        support: { demoBaseLibrary: { version: '2.1' } },
        file: 'a.demo',
        package: 'feature',
        line: 1,
        column: 6,
      },
      {
        rule: 'demo/template',
        file: 'b.tpl',
        line: 2,
        column: 3,
        severity: 'error',
      },
    ],
  })
  expect(inspect([wechat, demo], { ...options, platforms: [] })).toStrictEqual(
    report,
  )
  const lines: string[] = []

  expect(
    run(
      {
        ...options,
        reportDir: 'node',
        reports: ['console', 'json', 'sarif', 'html', 'prompt'],
      },
      line => lines.push(line),
    ),
  ).toStrictEqual(report)
  expect(lines.join('')).toContain('demoBaseLibrary')
  expect(lines.join('')).toContain('demo/template')
  writeFileSync(
    join(root, 'mp-doctor.config.mjs'),
    `
    import { demo } from '${fixture}'
    export default {
      platforms: [demo],
      platform: 'demo',
      targets: { demoBaseLibrary: '2.0' },
      extends: ['demo/recommended'],
    }
  `,
  )
  const result = cli('-r', 'json', '--report-dir', 'cli')

  expect(result.status).toBe(1)

  for (const dir of ['node', 'cli', 'plugin']) {
    expect(
      JSON.parse(readFileSync(join(root, dir, 'report.json'), 'utf8')),
    ).toStrictEqual(JSON.parse(JSON.stringify(report)))
  }

  const sarif: unknown = JSON.parse(
    readFileSync(join(root, 'node/report.sarif'), 'utf8'),
  )

  expect(sarif).toMatchObject({
    runs: [
      {
        properties: { platform: 'demo', targets: { demoBaseLibrary: '2.0' } },
        results: [{ ruleId: 'demo/api' }, { ruleId: 'demo/template' }],
      },
    ],
  })

  for (const name of ['index.html', 'prompt.md']) {
    const text = readFileSync(join(root, 'node', name), 'utf8')

    expect(text).toContain('demoBaseLibrary')
    expect(text).toContain('demo/template')
    expect(text).not.toContain('mp-weixin')
  }
}, 15000)

it('allows platform overrides in CLI queries, validation, prompts, and scans', () => {
  const { root, file, cli } = createProject()

  writeFileSync(
    join(root, 'custom.mjs'),
    `
    import { demo } from '${fixture}'
    export default { platforms: [demo], platform: 'mp-weixin' }
  `,
  )
  const args = ['-c', 'custom.mjs', '--platform', 'demo']
  const printed = cli('print-config', ...args)

  expect(printed.status).toBe(0)
  expect(JSON.parse(printed.stdout)).toMatchObject({
    platform: 'demo',
    outDir: join(realpathSync(root), 'mp'),
    rules: { 'demo/api': 'warn' },
  })
  expect(printed.stdout).not.toContain('wechat/')
  expect(printed.stdout).not.toContain('"platforms"')
  expect(cli('rules', 'demo/api', ...args).stdout).toContain('Demo API')
  expect(cli('rules', 'wechat/api-version', ...args).status).toBe(2)
  expect(cli('presets', ...args).stdout).toContain('demo/recommended')
  expect(cli('validate', ...args).status).toBe(0)
  expect(cli('validate', '--platform', 'demo').status).toBe(2)
  const prompt = cli('prompt', 'plugin', ...args)

  expect(prompt.stdout).toContain('Support demo.')
  expect(prompt.stdout).toContain('.tpl')
  expect(prompt.stdout).toContain(
    "validate --platform demo --config 'custom.mjs'",
  )
  expect(prompt.stdout).not.toContain('Support mp-weixin.')
  file('a.demo', 'demo.ping()')
  expect(cli(...args).stdout).toContain('demo.ping')
  expect(cli(...args, '--wechat', '2.0').status).toBe(2)
}, 15000)

it('uses an injected default platform and the bundler output directory in standalone plugins', async () => {
  const { root } = createProject()
  const plugin = createMpDoctor([demo])

  await build({
    absWorkingDir: root,
    stdin: { contents: 'demo.ping()' },
    outfile: 'other/app.js',
    plugins: [plugin.esbuild({ reports: ['json'] })],
  })
  expect(
    JSON.parse(
      readFileSync(join(root, 'reports/mp-doctor/report.json'), 'utf8'),
    ),
  ).toMatchObject({
    platform: 'demo',
    findings: [{ rule: 'demo/api', file: 'app.js', line: 1, column: 6 }],
  })
})

it('selects the built-in Douyin adapter consistently in Node, CLI and esbuild', async () => {
  const { root, outDir, file, cli } = createProject()
  const platform = 'mp-toutiao'
  const args = ['--platform', platform]
  const { config, ruleMetadata } = resolveConfig({ root, platform })

  expect(config.outDir).toBe(join(root, 'dist/build/mp-toutiao'))
  expect(config.reportDir).toBe(join(root, 'reports/mp-doctor'))
  expect(
    Object.keys(ruleMetadata).filter(id => id.startsWith('douyin/')),
  ).toHaveLength(10)
  expect(ruleMetadata).not.toHaveProperty('wechat/api-version')
  expect(JSON.parse(cli('rules', ...args).stdout)).toStrictEqual(ruleMetadata)
  expect(cli('presets', ...args).stdout).toContain('douyin/recommended')
  expect(cli('validate', ...args).status).toBe(0)
  expect(cli('mp', ...args, '--wechat', '3').status).toBe(2)
  expect(cli('mp', '--douyin', '2').status).toBe(2)

  file('home.ttml', '<open-data/>')
  const options = defineConfig({
    root,
    outDir,
    platform,
    targets: { douyinBaseLibrary: '2.10' },
    reports: ['json'],
  })

  await build({
    absWorkingDir: root,
    stdin: { contents: 'tt.getEnterOptionsSync()' },
    outfile: 'mp/app.js',
    plugins: [doctor({ ...options, reportDir: 'plugin/{platform}' })],
  })
  expect(
    cli(
      'mp',
      ...args,
      '--douyin',
      '2.10',
      '-r',
      'json',
      '--report-dir',
      'cli/{platform}',
    ).status,
  ).toBe(0)
  const expected = run({ ...options, reportDir: 'node/{platform}' })

  expect(expected.findings).toMatchObject([
    { rule: 'douyin/api-version' },
    { rule: 'douyin/component-version' },
  ])

  for (const dir of ['node', 'plugin', 'cli']) {
    expect(
      JSON.parse(
        readFileSync(join(root, dir, platform, 'report.json'), 'utf8'),
      ),
    ).toStrictEqual(JSON.parse(JSON.stringify(expected)))
  }
}, 15000)

it('expands platform placeholders before validation and keeps resolved paths stable', () => {
  const { root, outDir, file } = createProject()

  file('app.js', 'items.at(1)')

  for (const { name: platform } of platforms) {
    const { config } = resolveConfig({
      root,
      outDir,
      platform,
      baseline: 'ci/{platform}.json',
      reportDir: 'reports/{platform}',
    })

    expect(config.baseline).toBe(join(root, 'ci', `${platform}.json`))
    expect(config.reportDir).toBe(join(root, 'reports', platform))
    expect(resolveConfig(config).config).toStrictEqual(config)
    analyze({ ...config, updateBaseline: true })
    expect(analyze(config).summary.existing).toBe(1)
  }

  expect(() =>
    analyze({ root, outDir, baseline: 'mp/{platform}.json' }),
  ).toThrow('outside the build directory')
})

it('uses the same Alipay targets and diagnostics in the CLI, Node API and bundler', async () => {
  const { root, outDir, file, cli } = createProject()
  const platform = 'mp-alipay'
  const args = ['--platform', platform]
  const { config, ruleMetadata } = resolveConfig({ root, platform })

  expect(config.outDir).toBe(join(root, 'dist/build/mp-alipay'))
  expect(ruleMetadata).not.toHaveProperty('wechat/wxs-syntax')
  expect(ruleMetadata).not.toHaveProperty('douyin/api-version')
  expect(JSON.parse(cli('rules', ...args).stdout)).toStrictEqual(ruleMetadata)
  expect(cli('presets', ...args).stdout).toContain('alipay/strict')
  expect(cli('mp', ...args, '--douyin', '2').status).toBe(2)
  expect(cli('mp', '--alipay', '2').status).toBe(2)

  const options = defineConfig({
    root,
    platform,
    outDir,
    targets: { alipayBaseLibrary: '2.10' },
    reports: ['json'],
  })

  file('home.axml', '<page-container/>')
  await build({
    absWorkingDir: root,
    stdin: { contents: 'my.getEnterOptionsSync()' },
    outfile: 'mp/app.js',
    plugins: [doctor({ ...options, reportDir: 'plugin/{platform}' })],
  })
  expect(
    cli(
      'mp',
      ...args,
      '--alipay',
      '2.10',
      '-r',
      'json',
      '--report-dir',
      'cli/{platform}',
    ).status,
  ).toBe(0)
  const report = analyze(options)

  expect(report.findings).toMatchObject([
    { rule: 'alipay/api-version', line: 1, column: 4, status: 'supported' },
    {
      rule: 'alipay/component-version',
      line: 1,
      column: 1,
      status: 'supported',
    },
  ])

  for (const dir of ['plugin', 'cli']) {
    expect(
      JSON.parse(
        readFileSync(join(root, dir, platform, 'report.json'), 'utf8'),
      ),
    ).toStrictEqual(JSON.parse(JSON.stringify(report)))
  }
}, 15000)

it('lists the same ordered registry as the API and defaults to WeChat', () => {
  const { cli } = createProject()

  expect(platforms.map(adapter => adapter.name)).toStrictEqual([
    'mp-weixin',
    'mp-toutiao',
    'mp-alipay',
    'mp-qq',
    'mp-baidu',
    'mp-xhs',
  ])
  expect(JSON.parse(cli('platforms', '--json').stdout)).toStrictEqual(
    platforms.map(({ name, target, defaultOutDir }, index) => ({
      name,
      target,
      defaultOutDir,
      selected: index === 0,
    })),
  )
})

it.each([
  ['mp-qq', 'qq', 'qq.getBackgroundFetchData()', '1.14.0'],
  ['mp-baidu', 'baidu', 'swan.onAppShow()', '3.60.2'],
  ['mp-xhs', 'xhs', 'xhs.createInnerAudioContext()', '3.148.0'],
] as const)(
  'matches API, CLI and bundled reports for %s',
  async (platform, namespace, code, version) => {
    const { root, outDir, cli } = createProject()
    const options = {
      root,
      outDir,
      platform,
      targets: { [`${namespace}BaseLibrary`]: version },
    }

    expect(resolveConfig({ root, platform }).config.outDir).toBe(
      join(root, 'dist/build', platform),
    )
    await build({
      absWorkingDir: root,
      stdin: { contents: code },
      outfile: 'mp/app.js',
      plugins: [doctor({ ...options, reports: ['json'], reportDir: 'plugin' })],
    })
    expect(
      cli(
        'mp',
        '--platform',
        platform,
        `--${namespace}`,
        version,
        '-r',
        'json',
        '--report-dir',
        'cli',
      ).status,
    ).toBe(0)
    expect(cli('mp', `--${namespace}`, version).status).toBe(2)
    const report = analyze(options)

    expect(report.findings).toMatchObject([
      { rule: `${namespace}/api-version`, line: 1, status: 'supported' },
    ])

    for (const dir of ['plugin', 'cli']) {
      expect(
        JSON.parse(readFileSync(join(root, dir, 'report.json'), 'utf8')),
      ).toStrictEqual(JSON.parse(JSON.stringify(report)))
    }
  },
  15000,
)
