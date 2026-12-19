import { Buffer } from 'node:buffer'
import { unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

const map = JSON.stringify({
  version: 3,
  sources: ['src/home.ts'],
  sourcesContent: ["before\r\n  Intl.x()\r\nafter\r\n'private' * 2"],
  mappings: 'AACE',
})

it.each([
  `data:application/json;charset=utf-8;base64,${Buffer.from(map).toString('base64')}`,
  `data:application/json,${encodeURIComponent(map)}`,
])(
  'maps inline JSON and keeps context collection separate from cache hits %#',
  url => {
    const { file, outDir } = createProject()
    const scan = core.createIncrementalAnalyzer(wechat)

    file('app.js', `Intl.x()\n//# sourceMappingURL=${url}`)
    file('app.js.map', '{')
    const options = { outDir, reports: ['html'] as ['html'] }
    const report = scan(options)

    expect(report.findings).toMatchObject([
      {
        file: 'app.js',
        snippet: 'Intl.x()',
        rule: 'js/no-intl',
        line: 1,
        column: 1,
        source: { file: 'src/home.ts', line: 2, column: 3 },
        sourceSnippet: '  1 | before\n> 2 |   Intl.x()\n  3 | after',
      },
    ])
    expect(scan(options)).toStrictEqual(report)
    expect(
      scan({ ...options, reportOptions: { includeSourceContext: false } })
        .findings[0],
    ).not.toHaveProperty('sourceSnippet')
    expect(scan({ outDir })).toStrictEqual(analyze({ outDir }))
  },
)

it('tracks missing, changed and removed external maps relative to the generated file', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(wechat)
  const check = () => {
    const report = scan({ outDir })

    expect(report).toStrictEqual(analyze({ outDir }))

    return report.findings[0]
  }

  file(
    'pages/app.js',
    'Intl.x()\n//# sourceMappingURL=../maps/my%20app.map?build=2#v',
  )
  file('pages/app.js.map', map)
  expect(check()).not.toHaveProperty('source')
  file('maps/my app.map', map)
  expect(check()).toMatchObject({
    rule: 'js/no-intl',
    file: 'pages/app.js',
    line: 1,
    column: 1,
    source: { file: '../maps/src/home.ts', line: 2, column: 3 },
  })
  file(
    'maps/my app.map',
    map.replace('src/home.ts', '../node_modules/@demo/pkg/home.ts'),
  )
  expect(check()).toMatchObject({
    dependency: '@demo/pkg',
    source: { file: '../node_modules/@demo/pkg/home.ts' },
  })
  unlinkSync(join(outDir, 'maps/my app.map'))
  expect(check()).not.toHaveProperty('source')
})

it('maps style directives and honors the source root', () => {
  const { file, outDir } = createProject()

  file('pages/a.wxss', 'a{--x:red}\n/*# sourceMappingURL=/maps/main.map */')
  file(
    'maps/main.map',
    map.replace('"version"', '"sourceRoot":"../original","version"'),
  )
  expect(
    analyze({ outDir, extends: [], rules: { 'css/custom-properties': 'warn' } })
      .findings,
  ).toMatchObject([
    {
      rule: 'css/custom-properties',
      file: 'pages/a.wxss',
      line: 1,
      column: 3,
      source: { file: '../original/src/home.ts', line: 2, column: 3 },
    },
  ])
})

it('keeps generated positions when a map is inaccessible or its segment has no valid source', () => {
  const { file, outDir } = createProject()

  for (const [i, url] of [
    'https://example.org/map',
    '//example.org/map',
    '../outside.map',
    'bad%ZZ.map',
  ].entries()) {
    file(`${i}.js`, `Intl.x()\n//# sourceMappingURL=${url}`)
    file(`${i}.js.map`, map)
  }

  for (const [i, mappings] of ['A', 'ACAA', 'AADA', 'AAAD', 'AAAg'].entries()) {
    file(`bad${i}.js`, 'Intl.x()')
    file(`bad${i}.js.map`, map.replace('AACE', mappings))
  }

  const { findings } = analyze({ outDir })

  expect(findings).toHaveLength(9)

  for (const item of findings) {
    expect(item).toMatchObject({ rule: 'js/no-intl', line: 1, column: 1 })
    expect(item).not.toHaveProperty('source')
  }
})

it('reports malformed maps once and continues checking the script', () => {
  const { file, outDir } = createProject()

  file('a.map', '{')
  file('app.js', 'Intl.x()\n//# sourceMappingURL=a.map')
  file('inline.js', 'Intl.x()\n//# sourceMappingURL=data:application/json,%ZZ')
  const { findings } = analyze({
    outDir,
    rules: { 'mp/invalid-source-map': 'warn' },
  })

  expect(findings).toMatchObject([
    {
      rule: 'parse/error',
      feature: 'Invalid source map a.map',
      file: 'app.js',
      line: 1,
      column: 1,
    },
    { rule: 'js/no-intl', file: 'app.js', line: 1, column: 1 },
    { rule: 'parse/error', file: 'inline.js', line: 1, column: 1 },
    { rule: 'js/no-intl', file: 'inline.js', line: 1, column: 1 },
  ])
})

it('keeps the mapped column visible in long lines and ignores unavailable source text', () => {
  const { file, outDir } = createProject()

  file('app.js', 'Intl.x()')
  const write = (sourcesContent: (string | null)[]) =>
    file(
      'app.js.map',
      JSON.stringify({
        version: 3,
        sources: ['source.ts'],
        mappings: 'AAAwM',
        sourcesContent,
      }),
    )
  const read = () =>
    analyze({ outDir, reportOptions: { includeSourceContext: true } })
      .findings[0]

  write([`${'x'.repeat(200)}Intl.x()${'y'.repeat(150)}`])
  expect(read()).toMatchObject({
    rule: 'js/no-intl',
    file: 'app.js',
    line: 1,
    column: 1,
    source: { file: 'source.ts', line: 1, column: 201 },
  })
  expect(read()?.sourceSnippet).toContain('Intl.x()')
  expect(read()?.sourceSnippet?.length).toBeLessThan(175)
  write([null])
  expect(read()).not.toHaveProperty('sourceSnippet')
  expect(read()?.source?.file).toBe('source.ts')
})

it('extends embedded source indexes on demand and reuses earlier lines', () => {
  const { file, outDir } = createProject()

  file('app.js', 'Intl.x\nIntl.y\nIntl.z')
  file(
    'app.js.map',
    JSON.stringify({
      version: 3,
      sources: ['app.ts'],
      sourcesContent: [
        `first\r\nsecond\rthird\nfourth\nfifth\nsixth\n${'tail\n'.repeat(
          50000,
        )}`,
      ],
      mappings: 'AAAA;AAIA;AAHA',
    }),
  )
  const report = analyze({
    outDir,
    reportOptions: { includeSourceContext: true },
  })

  expect(report.findings.map(item => item.sourceSnippet)).toStrictEqual([
    '> 1 | first\n  2 | second',
    '  4 | fourth\n> 5 | fifth\n  6 | sixth',
    '  1 | first\n> 2 | second\n  3 | third',
  ])
})

it('traces local intermediate maps and invalidates missing, modified and cyclic stages', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(wechat)
  const check = () =>
    scan({ outDir, reports: ['html'] }).findings.find(
      item => item.rule === 'wechat/api-version',
    )

  file('app.js', '(0,wx.getWindowInfo)()')
  file(
    'app.js.map',
    JSON.stringify({ version: 3, sources: ['lib/out.js'], mappings: 'AAAA' }),
  )
  expect(check()?.source?.file).toBe('lib/out.js')
  file('lib/out.js.map', map)
  expect(check()).toMatchObject({
    line: 1,
    column: 7,
    source: { file: 'lib/src/home.ts', line: 2, column: 3 },
  })
  expect(check()?.sourceSnippet).toContain('Intl.x')
  file('lib/out.js.map', map.replace('home.ts', 'next.ts'))
  expect(check()?.source?.file).toBe('lib/src/next.ts')
  file(
    'lib/out.js.map',
    JSON.stringify({ version: 3, sources: ['../app.js'], mappings: 'AAAA' }),
  )
  expect(check()?.source?.file).toBe('app.js')
  file('lib/out.js.map', '{')
  expect(check()?.source?.file).toBe('lib/out.js')
})

it('uses an indexed inline intermediate map and stops at explicit remote links', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(wechat)
  const check = () => scan({ outDir, exclude: ['lib/mid.js'] }).findings[0]

  file('bundle.js', 'wx.getWindowInfo()')
  file(
    'bundle.js.map',
    JSON.stringify({ version: 3, sources: ['lib/mid.js'], mappings: 'AAAA' }),
  )
  file('lib/mid.js.map', map.replace('home.ts', 'ignored.ts'))
  file(
    'lib/mid.js',
    `//# sourceMappingURL=data:application/json,${encodeURIComponent(map)}`,
  )
  expect(check()).toMatchObject({
    rule: 'wechat/api-version',
    line: 1,
    column: 4,
    source: { file: 'lib/src/home.ts', line: 2, column: 3 },
  })
  file('lib/mid.js', '//# sourceMappingURL=https://example.org/mid.map')
  expect(check()?.source?.file).toBe('lib/mid.js')
  file('lib/mid.js', '//# sourceMappingURL=../maps/other.map')
  file('maps/other.map', map)
  expect(check()?.source?.file).toBe('maps/src/home.ts')
})

it('keeps source context aligned with Unicode script line separators', () => {
  const { file, outDir } = createProject()

  file('app.js', 'Intl.x()')
  file(
    'app.js.map',
    JSON.stringify({
      version: 3,
      sources: ['app.ts'],
      sourcesContent: ['before\u2028Intl.x()\u2029after'],
      mappings: 'AACA',
    }),
  )
  expect(analyze({ outDir, reports: ['html'] }).findings).toMatchObject([
    {
      file: 'app.js',
      rule: 'js/no-intl',
      line: 1,
      column: 1,
      source: { file: 'app.ts', line: 2, column: 1 },
      sourceSnippet: '  1 | before\n> 2 | Intl.x()\n  3 | after',
    },
  ])
})
