import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { RuleDefinition } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { createProject, run, analyze, core } from '#testing'
import { formatComparison } from '../src/comparison'
import { filterReport } from '../src/filter'
import { renderSizes } from '../src/html/sizes'

it('embeds the JSON report in HTML with original code snippets intact', () => {
  const { root, outDir, file } = createProject()

  file('app.js', 'Intl.x("</script> & café")')
  run({ root, outDir, reports: ['html', 'json'] })
  const dir = join(root, 'reports/mp-doctor')
  const html = readFileSync(join(dir, 'index.html'), 'utf8')
  const data =
    /<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(
      html,
    )?.[1]
  const report: unknown = JSON.parse(
    readFileSync(join(dir, 'report.json'), 'utf8'),
  )

  expect(report).toMatchObject({
    schemaVersion: 1,
    findings: [{ snippet: 'Intl.x("</script> & café")' }],
  })
  assert(data !== undefined, 'Missing export data in the HTML report')
  expect(JSON.parse(data)).toStrictEqual(report)
})

it('resolves local SARIF file URLs and falls back to artifacts for virtual sources without duplicate locations', () => {
  const { root, outDir, file } = createProject()
  const source = pathToFileURL(join(root, 'src/a #.ts')).href

  file('app.js', 'typeof Intl\ndocument.title')
  file(
    'app.js.map',
    JSON.stringify({
      version: 3,
      names: [],
      sources: [source, 'webpack:///src/virtual.ts'],
      mappings: 'AAAA;ACAA',
    }),
  )
  run({ root, outDir, reports: ['sarif'], rules: { 'js/document': 'error' } })
  const data: unknown = JSON.parse(
    readFileSync(join(root, 'reports/mp-doctor/report.sarif'), 'utf8'),
  )

  expect(data).toMatchObject({
    runs: [
      {
        results: [
          {
            level: 'note',
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: 'src/a%20%23.ts' },
                },
              },
            ],
          },
          {
            level: 'error',
            locations: [
              {
                physicalLocation: {
                  artifactLocation: { uri: 'mp/app.js' },
                  region: { startLine: 2 },
                },
              },
            ],
          },
        ],
      },
    ],
  })
  expect(data).not.toHaveProperty('runs.0.results.1.relatedLocations')
  expect(data).not.toHaveProperty('runs.0.results.1.baselineState')
})

it('preserves failure status when filtering and analyzes without writing files when reports is empty', () => {
  const { root, outDir, file } = createProject()

  file('a.js', '[1].at(0)')
  const options = {
    root,
    outDir,
    targets: { chrome: '120' },
    rules: { 'js/array-at': 'error' } as const,
  }

  expect(run({ ...options, reports: [] }).failed).toBe(true)
  expect(existsSync(join(root, 'reports'))).toBe(false)
  const result = run({
    ...options,
    reports: ['json'],
    reportOptions: { includeSupported: false },
  })

  expect(result.findings).toHaveLength(1)
  expect(
    JSON.parse(
      readFileSync(join(root, 'reports/mp-doctor/report.json'), 'utf8'),
    ),
  ).toMatchObject({ failed: true, findings: [], summary: { new: 1 } })
})

it('runs only platform checks with the WeChat preset and limits prompt entries without snippets by default', () => {
  const { root, file, outDir } = createProject()

  file('app.js', 'Intl.x(); wx.getWindowInfo(); wx.getWindowInfo()')
  const options = {
    root,
    outDir,
    extends: ['wechat/strict'],
  }
  const result = run({
    ...options,
    reports: ['prompt'],
    reportOptions: { prompt: { maxFindings: 1 } },
  })

  expect(result.findings.map(i => i.rule)).toStrictEqual([
    'wechat/api-version',
    'wechat/api-version',
  ])
  expect(result.failed).toBe(true)
  const text = readFileSync(join(root, 'reports/mp-doctor/prompt.md'), 'utf8')

  expect(text).toContain('app.js:1:14')
  expect(text).not.toMatch(/\p{Script=Han}/u)
  expect(text).not.toContain('snippet')
  expect(text.match(/wechat\/api-version/g)).toHaveLength(1)
})

it('maps graph diagnostics and related locations independently in JSON, HTML and SARIF', () => {
  const { root, outDir, file } = createProject()

  file('app.json', '{"subPackages":[{"root":"shop","pages":[]}]}')
  file('shop/app.js', "\nrequire('../lib')")
  file('lib.js', '  x\n//# sourceMappingURL=maps/lib.map')
  file('icon.png', 'x')
  file(
    'shop/app.js.map',
    JSON.stringify({
      version: 3,
      names: [],
      sources: ['../../app.ts'],
      mappings: ';AAAA',
    }),
  )
  file(
    'maps/lib.map',
    JSON.stringify({
      version: 3,
      names: [],
      sources: ['../../lib.ts'],
      mappings: 'EACA',
    }),
  )
  const sample: RuleDefinition = {
    meta: {
      name: 'sample',
      category: 'quality',
      description: 'Sample',
      suggestion: 'Fix.',
    },
    create({ report }) {
      return {
        references(graph) {
          const incoming = graph.incoming.get('lib.js')

          assert(incoming)

          for (const edge of incoming) {
            report({
              file: edge.from,
              offset: edge.offset,
              relatedLocations: [
                { file: edge.to, offset: 2, message: '<Target>' },
                { file: 'icon.png', offset: 0 },
              ],
            })
          }
        },
      }
    },
  }

  run({
    root,
    outDir,
    extends: [],
    plugins: { test: { rules: { sample } } },
    rules: { 'test/sample': 'warn' },
    reports: ['html', 'json', 'sarif'],
  })
  const read = (name: string) =>
    readFileSync(join(root, 'reports/mp-doctor', name), 'utf8')

  expect(JSON.parse(read('report.json'))).toMatchObject({
    findings: [
      {
        rule: 'test/sample',
        file: 'shop/app.js',
        package: 'shop',
        line: 2,
        column: 1,
        snippet: "require('../lib')",
        source: { file: '../../app.ts', line: 1, column: 1 },
        relatedLocations: [
          {
            file: 'lib.js',
            line: 1,
            column: 3,
            source: { file: '../lib.ts', line: 2, column: 1 },
          },
          { file: 'icon.png', line: 1, column: 1 },
        ],
      },
    ],
  })
  expect(read('index.html')).toContain(
    '&lt;Target&gt; · lib.js:1:3 · ../lib.ts:2:1',
  )
  expect(JSON.parse(read('report.sarif'))).toMatchObject({
    runs: [
      {
        results: [
          {
            relatedLocations: ['mp/shop/app.js', 'lib.ts', 'mp/icon.png'].map(
              (uri, i) => ({
                id: i + 1,
                physicalLocation: { artifactLocation: { uri } },
              }),
            ),
          },
        ],
      },
    ],
  })
})

it('versions legacy output without mutating the original and rejects future formats', () => {
  const { outDir, file } = createProject()

  file('app.js', 'App({})')
  const report = run({ outDir, reports: [] })

  delete report.schemaVersion
  expect(filterReport(report, {}).schemaVersion).toBe(1)
  expect(report).not.toHaveProperty('schemaVersion')
  // @ts-expect-error JavaScript callers can pass incompatible versions.
  expect(() => filterReport({ ...report, schemaVersion: 2 }, {})).toThrow(
    'schemaVersion',
  )
})

it('places failed limits first and bounds Markdown tables with untrusted names', () => {
  const { outDir, file } = createProject()

  file('app.js', 'App({})')
  const report = analyze({ outDir })
  const diff = core.compareReports(report, report)

  diff.checks = Array.from({ length: 55 }, (_, i) => ({
    metric: `package${i}`,
    actual: 0,
    limit: 1,
    passed: true,
  }))
  diff.checks.push({
    metric: '@team | [link](url)\n<script>',
    actual: 2,
    limit: 1,
    passed: false,
  })
  const text = formatComparison(diff, 'markdown')

  expect(text).toContain('&#64;team &#124; &#91;link&#93;(url) &lt;script&gt;')
  expect(text).toContain('6 more rows omitted.')
  expect(text.indexOf('FAIL')).toBeLessThan(text.indexOf('PASS'))
  expect(text).not.toContain('package54')
})

it('filters mapped origins without changing the full report or its failure status', () => {
  const { root, outDir, file } = createProject()

  file('home.js', 'Intl.x()')
  file('vendor.js', 'document.title')
  file(
    'vendor.js.map',
    JSON.stringify({
      version: 3,
      sources: ['node_modules/demo/index.ts'],
      mappings: 'AAAA',
    }),
  )
  const all = run({
    root,
    outDir,
    reports: ['json'],
    reportOptions: { origin: 'dependency' },
  })
  const json: unknown = JSON.parse(
    readFileSync(join(root, 'reports/mp-doctor/report.json'), 'utf8'),
  )

  expect(all.findings).toHaveLength(2)
  expect(json).toMatchObject({
    failed: all.failed,
    summary: all.summary,
    findings: [{ file: 'vendor.js', dependency: 'demo' }],
  })
  expect(filterReport(all, { origin: 'application' }).findings).toMatchObject([
    { file: 'home.js' },
  ])
})

it('renders escaped migration paths and file growth in all comparison formats', () => {
  const { root, outDir, file } = createProject()
  const options = {
    root,
    outDir,
    reportOptions: { includeReferences: true, includeFileSizes: true },
  }

  file('app.json', '{"subPackages":[{"root":"shop","pages":["start"]}]}')
  file('shop/start.js', "require('../a&b')")
  file('a&b.js', 'abc')
  const before = analyze(options)

  file('a&b.js', 'abcdef')
  run({ ...options, reports: ['html'] })
  const html = readFileSync(join(root, 'reports/mp-doctor/index.html'), 'utf8')

  expect(html).toContain('Move file to shop')
  expect(html).toContain('data-file="a&amp;b.js"')
  const comparison = core.compareReports(before, analyze(options))

  expect(formatComparison(comparison)).toContain('a&b.js (+3 B)')
  expect(formatComparison(comparison, 'html')).toContain('a&amp;b.js (+3 B)')
  expect(formatComparison(comparison, 'markdown')).toContain('Growth driver')
})

it('renders older size recommendations without assuming a successful assessment', () => {
  const { file, outDir } = createProject()

  file('a.js', 'abc')
  const report = analyze({ outDir })

  assert(report.sizeAnalysis)
  report.sizeAnalysis.recommendations = [
    {
      kind: 'move-file',
      scope: 'main',
      target: 'shop',
      files: ['a.js'],
      estimatedBytes: 3,
    },
    {
      kind: 'deduplicate',
      scope: 'total',
      files: ['a.png', 'b.png'],
      estimatedBytes: 5,
    },
  ]
  const html = renderSizes(report)

  expect(html).toContain('unassessed')
  expect(html).toContain('Move file to shop')
  expect(html).not.toContain('undefined')
})

it('summarizes saved PR risk totals, mapped positions, duplicates and independent estimates', () => {
  const { file, outDir } = createProject()

  file('app.js', 'Intl.x()')
  const before = analyze({ outDir })
  const item = before.findings[0]!
  const base = core.parseReportSnapshot({
    ...before,
    sizeAnalysis: { duplicateBytes: 2048 },
  })
  const current = core.parseReportSnapshot({
    ...before,
    findings: [
      { ...item, severity: 'error' },
      {
        ...item,
        source: { file: 'src/a|b.ts', line: 2, column: 5 },
        feature: '<unsafe>',
      },
    ],
    sizeAnalysis: {
      duplicateBytes: 1024,
      recommendations: [
        {
          kind: 'deduplicate',
          scope: 'total',
          estimatedBytes: 1024,
          status: 'recommended',
          files: ['@assets/a.png', 'b.png'],
        },
        {
          kind: 'move-file',
          scope: 'main',
          estimatedBytes: 512,
          status: 'review',
          files: ['x.js'],
          target: 'shop',
        },
        {
          kind: 'move-file',
          scope: 'main',
          estimatedBytes: 9999,
          status: 'blocked',
          files: ['blocked.js'],
          target: 'other',
        },
      ],
    },
  })
  const diff = core.compareReports(base, current)

  expect(diff.riskCounts).toStrictEqual({
    error: { previous: 0, current: 1, delta: 1 },
    warn: { previous: 1, current: 1, delta: 0 },
  })
  expect(diff.added).toHaveLength(1)
  expect(diff.changed).toHaveLength(1)
  const summary = formatComparison(diff, 'markdown')

  expect(summary).toContain('| Errors | 0 | 1 | +1 |')
  expect(summary).toContain('| Warnings | 1 | 1 | 0 |')
  expect(summary).toContain(
    '| Duplicate assets | 2.00 KiB | 1.00 KiB | -1.00 KiB |',
  )
  expect(summary).toContain('src/a&#124;b.ts:2:5 (generated app.js:1:1)')
  expect(summary).toContain('&lt;unsafe&gt;')
  expect(summary).toContain(
    'Merge identical assets | recommended | total | 1.00 KiB | &#64;assets/a.png',
  )
  expect(summary).toContain('Move file to shop | review | main | 512 B')
  expect(summary).toContain('1 blocked')
  expect(summary).not.toContain('blocked.js')
  expect(
    formatComparison(core.compareReports(before, current), 'markdown'),
  ).not.toContain('Duplicate assets')
})

it('links only valid web documentation URLs while retaining original JSON values', () => {
  const { root, outDir, file } = createProject()

  file('app.js', 'App({})')
  const urls = [
    'data:text/plain,example',
    'javascript:void(0)',
    'https://',
    'https://example.org/docs?a=1&b=2',
  ]
  const links: RuleDefinition = {
    meta: {
      name: 'links',
      category: 'custom',
      description: 'Docs',
      suggestion: 'See documentation',
    },
    create({ report }) {
      return {
        script() {
          for (const url of urls) {
            report({ offset: 0, url })
          }
        },
      }
    },
  }
  const result = run({
    root,
    outDir,
    reports: ['html'],
    extends: [],
    plugins: { local: { rules: { links } } },
    rules: { 'local/links': 'warn' },
  })
  const html = readFileSync(join(root, 'reports/mp-doctor/index.html'), 'utf8')

  expect(result.findings.map(item => item.url)).toStrictEqual(urls)
  expect(html.match(/>Documentation<\/a>/g)).toHaveLength(1)
  expect(html).toContain('href="https://example.org/docs?a=1&amp;b=2"')
})
