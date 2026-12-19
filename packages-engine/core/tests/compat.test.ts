import { expect, it } from 'vitest'
import { createProject, analyze } from '#testing'

it('uses lower Browserslist bounds, prefers explicit targets, and tracks polyfills per browser', () => {
  const { outDir, file } = createProject()

  file('app.js', '[1].at(0)')
  const report = analyze({
    outDir,
    browserslist: ['ios_saf 15', 'chrome 80', 'chrome 81', 'firefox 90'],
    targets: { chrome: '100' },
  })

  expect(report.targets).toStrictEqual({ ios: '15.0', chrome: '100' })
  expect(report.findings[0]).toMatchObject({
    status: 'unsupported',
    polyfill: { module: 'es.array.at', requiredBy: ['ios'], loaded: false },
  })
  expect(() => analyze({ outDir, browserslist: 'Firefox 90' })).toThrow(
    'Browserslist',
  )
})

it('tracks global polyfills in load order and skips conditional imports, local require, and pure modules', () => {
  const { outDir, file } = createProject()

  file(
    'a.js',
    `[1].at(0);require("core-js/modules/es.array.at.js");[1].at(0);"a".at(0)`,
  )
  file('b.js', `Object.hasOwn({},'x');import "core-js/es/object/has-own"`)
  file(
    'c.js',
    `if (enabled) require("core-js/stable");import "core-js-pure/stable"; [1].at(0)`,
  )
  file('d.js', `function require(){};require("core-js/stable");[1].at(0)`)
  const { findings } = analyze({ outDir, targets: { chrome: '70' } })

  expect(findings).toMatchObject([
    { guarded: false, severity: 'warn' },
    {
      guarded: true,
      severity: 'info',
      status: 'unsupported',
      polyfill: { loaded: true },
    },
    { guarded: false, rule: 'js/string-at' },
    { guarded: true, rule: 'js/object-has-own' },
    { guarded: false, file: 'c.js' },
    { guarded: false, file: 'd.js' },
  ])
})

it('uses the lowest browser support level and respects explicit severity overrides', () => {
  const { outDir, file } = createProject()

  file('app.css', '.a{backdrop-filter:blur(2px)}')
  const partial = analyze({ outDir, targets: { ios: '15', chrome: '100' } })

  expect(partial.findings).toMatchObject([
    {
      status: 'partial',
      severity: 'warn',
      support: { ios: { status: 'partial' }, chrome: { status: 'supported' } },
    },
  ])
  expect(
    analyze({ outDir, targets: { ios: '15', chrome: '60' } }).findings,
  ).toMatchObject([{ status: 'unsupported' }])
  expect(
    analyze({
      outDir,
      targets: { chrome: '100' },
      rules: { 'css/backdrop-filter': 'error' },
    }),
  ).toMatchObject({
    failed: true,
    findings: [{ status: 'supported', severity: 'error' }],
  })
})

it('uses adapter versions for host globals independently of browser support', () => {
  const { outDir, file } = createProject()
  const adapter = {
    name: 'demo',
    defaultOutDir: 'build',
    target: 'demoBaseLibrary',
    rules: {
      'demo/api': {
        meta: {
          name: 'api',
          description: 'Demo API',
          category: 'compatibility',
          suggestion: 'Check the host version.',
        },
      },
    },
    host: {
      global: 'demo',
      versions: {},
      rule: 'demo/api',
      globalVersions: { fetch: '2.10' },
    },
  } as const

  file('app.js', 'fetch(url)\nnew TextDecoder()\nfunction f(fetch) { fetch() }')
  const scan = (version: string) =>
    analyze({
      outDir,
      platforms: [adapter],
      platform: 'demo',
      targets: { chrome: '130', demoBaseLibrary: version },
    }).findings

  expect(scan('2.9')).toMatchObject([
    {
      rule: 'js/fetch',
      line: 1,
      column: 1,
      status: 'unsupported',
      support: { demoBaseLibrary: { version: '2.10' } },
    },
    {
      rule: 'js/text-decoder',
      line: 2,
      column: 5,
      status: 'unknown',
      support: {},
    },
  ])
  expect(scan('2.10')[0]).toMatchObject({
    status: 'supported',
    severity: 'info',
  })
})

it('compares each logical property and view transition syntax against its own MDN entry', () => {
  const { outDir, file } = createProject()

  file(
    'app.css',
    [
      'a{margin-inline-start:0;margin-inline:0}',
      'b{color:red;color:var(--c);position:-webkit-sticky;position:sticky}',
      'c{left:anchor(left)}',
      '@view-transition { navigation: auto }',
      '::view-transition-old(root) { opacity: 0 }',
    ].join('\n'),
  )
  expect(analyze({ outDir, targets: { chrome: '80' } }).findings).toMatchObject(
    [
      {
        rule: 'css/logical-properties',
        line: 1,
        column: 3,
        status: 'supported',
      },
      {
        rule: 'css/logical-properties',
        line: 1,
        column: 25,
        status: 'unsupported',
      },
      { rule: 'css/custom-properties', line: 2, column: 19, guarded: true },
      { rule: 'css/position-sticky', line: 2, guarded: true },
      {
        rule: 'css/anchor-positioning',
        line: 3,
        column: 8,
        status: 'unsupported',
      },
      {
        rule: 'css/view-transition',
        line: 5,
        column: 1,
        status: 'unsupported',
      },
      {
        rule: 'css/view-transition',
        line: 4,
        column: 1,
        status: 'unsupported',
      },
    ],
  )
})

it.each([
  ['mp-weixin', 'wechatBaseLibrary'],
  ['mp-toutiao', 'douyinBaseLibrary'],
  ['mp-alipay', 'alipayBaseLibrary'],
  ['mp-qq', 'qqBaseLibrary'],
  ['mp-baidu', 'baiduBaseLibrary'],
  ['mp-xhs', 'xhsBaseLibrary'],
] as const)(
  'distinguishes unavailable and undocumented globals on %s',
  (platform, target) => {
    const { outDir, file } = createProject()

    file(
      'app.js',
      [
        'window.x',
        'typeof document',
        'navigator.userAgent',
        'localStorage.getItem(key)',
        'new TextDecoder()',
        'function local(window, document, navigator, localStorage){window.x;document.title;navigator.userAgent;localStorage.clear()}',
      ].join('\n'),
    )
    const support = { [target]: { version: null, status: 'unsupported' } }

    for (const targets of [{}, { chrome: '130', [target]: '99.0' }]) {
      expect(analyze({ platform, outDir, targets }).findings).toMatchObject([
        {
          rule: 'js/window',
          line: 1,
          column: 1,
          status: 'unsupported',
          support,
          severity: 'warn',
        },
        {
          rule: 'js/document',
          line: 2,
          column: 8,
          status: 'unsupported',
          support,
          guarded: true,
          severity: 'info',
        },
        {
          rule: 'js/navigator',
          line: 3,
          column: 1,
          status: 'unsupported',
          support,
        },
        {
          rule: 'js/local-storage',
          line: 4,
          column: 1,
          status: 'unsupported',
          support,
        },
        {
          rule: 'js/text-decoder',
          line: 5,
          column: 5,
          status: 'unknown',
          support: {},
        },
      ])
    }
  },
)

it('keeps fetch support specific to the host without duplicate API findings', () => {
  const { outDir, file } = createProject()

  file('app.js', 'fetch(url)\nfunction local(fetch) { fetch(url) }')
  const location = { rule: 'js/fetch', line: 1, column: 1 }

  expect(analyze({ outDir }).findings).toMatchObject([
    {
      ...location,
      status: 'unsupported',
      support: { wechatBaseLibrary: { version: null, status: 'unsupported' } },
    },
  ])
  expect(analyze({ outDir, platform: 'mp-qq' }).findings).toMatchObject([
    { ...location, status: 'unknown', support: {} },
  ])
})

it.each([
  ['mp-weixin', 'wechat', 'requirePlugin', ['1.9.5', '1.9.6']],
  ['mp-weixin', 'wechat', 'requireMiniProgram', ['2.11.0', '2.11.1']],
  ['mp-alipay', 'alipay', 'requirePlugin', ['1.22.3', '1.22.4']],
  ['mp-alipay', 'alipay', 'requireMiniProgram', ['2.7.6', '2.7.7']],
  ['mp-toutiao', 'douyin', 'requirePlugin', ['3.48.9', '3.49.0']],
  ['mp-toutiao', 'douyin', 'importPlugin', ['3.48.9', '3.49.0']],
] as const)(
  'checks %s %s global %s at the documented boundary',
  (platform, namespace, name, [below, minimum]) => {
    const { outDir, file } = createProject()
    const target = `${namespace}BaseLibrary`
    const rule = `${namespace}/api-version`
    const call = `${name}()`
    const expected = {
      rule,
      feature: name,
      line: 1,
      column: 15,
      support: { [target]: { version: minimum } },
    }
    const scan = (version: string) =>
      analyze({
        outDir,
        platform,
        targets: { [target]: version },
      }).findings

    file('app.js', `exports.f=()=>${call}`)
    expect(analyze({ outDir, platform }).findings).toMatchObject([
      { ...expected, status: 'unknown' },
    ])
    expect(scan(below)).toMatchObject([
      { ...expected, status: 'unsupported', severity: 'warn' },
    ])
    expect(scan(minimum)).toMatchObject([
      { ...expected, status: 'supported', severity: 'info' },
    ])
    file('app.js', `function f(${name}) { ${call} }\nobj.${call}`)
    expect(scan(below)).toStrictEqual([])
  },
)

it('respects guards and ignores plugin functions absent from the selected adapter', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    [
      'if (typeof requirePlugin === "function") requirePlugin("p")',
      'if (wx.canIUse("requirePlugin")) requirePlugin("p")',
      'importPlugin("p")',
    ].join('\n'),
  )
  const expected = {
    rule: 'wechat/api-version',
    feature: 'requirePlugin',
    guarded: true,
    severity: 'info',
  }

  const probe = {
    rule: 'wechat/api-version',
    feature: 'wx.canIUse',
    line: 2,
    column: 8,
  }

  expect(analyze({ outDir }).findings).toMatchObject([
    { ...expected, line: 1, column: 42 },
    probe,
    { ...expected, line: 2, column: 34 },
  ])
  expect(
    analyze({
      outDir,
      rules: { 'wechat/api-version': ['warn', { ignoreGuarded: true }] },
    }).findings,
  ).toMatchObject([probe])
  expect(analyze({ outDir, platform: 'mp-xhs' }).findings).toStrictEqual([])
})
