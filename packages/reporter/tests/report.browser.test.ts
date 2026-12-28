import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { parse } from 'csv-parse/sync'
import { chromium } from 'playwright'
import type { Browser, Locator, Page } from 'playwright'
import { beforeAll, expect, it, onTestFinished } from 'vitest'
import { createProject, run } from '#testing'

let browser: Browser

beforeAll(async () => {
  browser = await chromium.launch()

  return () => browser.close()
})

const header = [
  'Severity',
  'Feature and confidence',
  'Location and snippet',
  'Support and minimum versions',
  'Suggestion',
]
const script = 'Intl.x("café,example")\nconst next = 1'

const marker = process.platform === 'win32' ? '&copy;' : '<mark>'

async function expectReportLogo(page: Page) {
  const icon = await page.locator('link[rel="icon"]').getAttribute('href')
  const logo = page.locator('h1 img, header b img')

  expect(icon).toMatch(/^data:image\/svg\+xml[;,]/)
  expect(await logo.getAttribute('src')).toBe(icon)
  expect(
    await logo.evaluate(
      image => image instanceof HTMLImageElement && image.naturalWidth,
    ),
  ).toBeGreaterThan(0)
}

async function openReport(feature = '=Marker,"café"') {
  const { root, outDir, file } = createProject()

  file('app.json', '{"subPackages":[{"root":"shop","pages":[]}]}')
  file('app.js', 'document.title')
  file('probe.js', 'typeof window')
  file('shop/miniprogram_npm/demo/index.js', script)
  run({
    root,
    outDir,
    reports: ['html', 'json'],
    rules: { 'js/no-intl': 'error' },
    customRules: [
      {
        id: 'custom/label',
        feature,
        suggestion: '@Check marker',
        check({ code }) {
          return code.includes('café') ? [{ offset: 0 }] : []
        },
      },
    ],
  })

  const dir = join(root, 'reports/mp-doctor')
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  await page.goto(pathToFileURL(join(dir, 'index.html')).href)

  return {
    page,
    dir,
    search: page.getByRole('searchbox', { name: 'Search' }),
    level: page.getByRole('combobox', { name: 'Severity' }),
    rules: page.locator('tbody tr:visible code'),
  }
}

async function choose(trigger: Locator, name: string) {
  await trigger.click()
  await trigger.page().getByRole('option', { name, exact: true }).click()
}

async function download(page: Page, format: 'CSV' | 'JSON') {
  const [result] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: `Export ${format}` }).click(),
  ])

  expect(result.suggestedFilename()).toBe(`report.${format.toLowerCase()}`)

  return readFileSync(await result.path(), 'utf8')
}

it('combines case-insensitive search with severity filters and restores all findings on reset', async () => {
  const { search, level, rules } = await openReport()
  const all = ['js/document', 'js/window', 'custom/label', 'js/no-intl']

  expect(await rules.allTextContents()).toStrictEqual(all)
  await search.fill('DeMo')
  expect(await rules.allTextContents()).toStrictEqual([
    'custom/label',
    'js/no-intl',
  ])
  await choose(level, 'error')
  expect(await rules.allTextContents()).toStrictEqual(['js/no-intl'])
  await search.fill('Marker')
  expect(await rules.count()).toBe(0)
  await choose(level, 'All severities')
  expect(await rules.allTextContents()).toStrictEqual(['custom/label'])
  await search.clear()
  expect(await rules.allTextContents()).toStrictEqual(all)
  await choose(level, 'info')
  expect(await rules.allTextContents()).toStrictEqual(['js/window'])
})

it('embeds the same offline logo in the report heading and favicon', async () => {
  const { page } = await openReport()

  expect(await page.locator('h1').innerText()).toBe('MP Doctor')
  await expectReportLogo(page)
})

it('exports filtered CSV rows, preserves Unicode text, quotes, and line breaks, and escapes formula prefixes', async () => {
  const { page, search, level } = await openReport()

  await search.fill('shop')
  await choose(level, 'warn')
  const csv = await download(page, 'CSV')

  expect(csv.startsWith('\uFEFF')).toBe(true)
  expect(csv).toContain('\r\n')
  const rows = parse(csv, { bom: true })

  expect(rows).toHaveLength(2)
  expect(rows[0]).toStrictEqual(header)
  expect(rows[1]).toStrictEqual([
    'warn\nNew',
    expect.stringContaining(`'=Marker,"café"\ncustom/label`),
    expect.stringContaining(script),
    'unknown',
    "'@Check marker",
  ])
  expect(rows[1]?.[2]).toContain('shop/miniprogram_npm/demo/index.js:1:1')

  await choose(level, 'All severities')
  const expanded = parse(await download(page, 'CSV'), { bom: true })

  expect(expanded).toHaveLength(3)
  expect(expanded[1]).toStrictEqual(rows[1])
  expect(expanded[2]?.[1]).toContain('js/no-intl')
})

it('treats a formula prefix after nonbreaking spaces as text in CSV', async () => {
  const { page, search } = await openReport('\u00A0=Marker')

  await search.fill('Marker')
  const rows = parse(await download(page, 'CSV'), { bom: true })

  expect(rows[1]?.[1]).toContain("'\u00A0=Marker")
})

it('exports only CSV headers and the full JSON report when no rows match', async () => {
  const { page, dir, search } = await openReport()

  await search.fill('no matching diagnostic')
  expect(await page.getByText('No matching diagnostics.').isVisible()).toBe(
    true,
  )
  const csv = await download(page, 'CSV')
  const json = await download(page, 'JSON')
  const report: unknown = JSON.parse(
    readFileSync(join(dir, 'report.json'), 'utf8'),
  )

  expect(parse(csv, { bom: true })).toStrictEqual([header])
  expect(JSON.parse(json)).toStrictEqual(report)
})

it('keeps package budgets and escaped duplicate paths visible outside filtered diagnostics', async () => {
  const { root, outDir, file } = createProject()

  file('app.json', '{"subPackages":[{"root":"shop","pages":[]}]}')
  file(`a${marker}.png`, 'bytes')
  file('shop/b.png', 'bytes')
  run({
    root,
    outDir,
    reports: ['html'],
    extends: ['performance'],
    rules: {
      'wechat/package-size': ['error', { maxBytes: 50 }],
      'wechat/main-package-size': ['error', { maxBytes: 32 }],
      'wechat/total-package-size': ['error', { maxBytes: 128 }],
    },
  })
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  await page.getByRole('searchbox').fill('Original asset')
  const related = page.locator('#findings tbody tr:visible')

  expect(await related.count()).toBe(1)
  expect(await related.innerText()).toContain(
    `Original asset · a${marker}.png:1:1`,
  )
  expect(await related.locator('mark').count()).toBe(0)
  await page.getByRole('searchbox').fill('unmatched')
  const sizes = page.locator('#sizes')

  const budgets = sizes.getByRole('table', { name: 'Package budgets' })
  const suggestions = sizes.getByRole('table', {
    name: 'Optimization suggestions',
  })

  expect(await budgets.locator('tbody tr:visible').count()).toBe(2)
  expect(await suggestions.locator('tbody tr:visible').count()).toBe(1)
  expect(await suggestions.innerText()).toContain('Merge identical assets')
  expect(await suggestions.innerText()).toContain('5 B')
  expect(await sizes.locator('progress').count()).toBe(3)
  expect(await sizes.locator('.over').count()).toBe(1)
  expect(await sizes.locator('mark').count()).toBe(0)
  expect(await sizes.innerText()).toContain(`a${marker}.png`)
  expect(await sizes.innerText()).toContain('Duplicate assets · 5 B redundant')
  expect(parse(await download(page, 'CSV'), { bom: true })).toStrictEqual([
    header,
  ])
})

it('renders the comparison with escaped finding paths and signed byte changes', async () => {
  const { root, outDir, file, cli } = createProject()

  file('app.js', 'App({})')
  run({
    root,
    outDir,
    reportDir: 'old',
    reports: ['json'],
    reportOptions: { includeFileSizes: true },
  })
  file(`a${marker}.js`, 'Intl.x()')
  run({
    root,
    outDir,
    reportDir: 'new',
    reports: ['json'],
    reportOptions: { includeFileSizes: true },
  })
  const html = cli('compare', 'old/report.json', 'new/report.json', '--html')
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  expect(html.status).toBe(0)
  await page.setContent(html.stdout)
  await expectReportLogo(page)
  expect(await page.locator('.changes .delta').innerText()).toBe('+8')
  expect(
    await page.locator('.changes .delta i').getAttribute('style'),
  ).toContain('width:50%')
  expect(await page.locator('mark').count()).toBe(0)
  expect(
    await page.getByRole('row').filter({ hasText: 'Total bytes' }).innerText(),
  ).toContain('+8')
  expect(
    await page.getByRole('row').filter({ hasText: 'js/no-intl' }).innerText(),
  ).toContain(`a${marker}.js:1:1`)
})

it('combines exact dependency filters with search, severity and CSV while keeping mapped sizes unknown', async () => {
  const { root, outDir, file } = createProject()

  file('miniprogram_npm/demo/index.js', 'Intl.x(); document.title')
  file('miniprogram_npm/demo-extra/index.js', 'Intl.x()')
  file('miniprogram_npm/quiet/index.js', 'App({})')
  file('app.js', 'Intl.x()')
  file(
    'app.js.map',
    JSON.stringify({
      version: 3,
      sources: ['../node_modules/@scope/mapped/index.ts'],
      names: [],
      mappings: 'AAAA',
    }),
  )
  run({ root, outDir, reports: ['html'], rules: { 'js/no-intl': 'error' } })
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  const table = page.locator('#dependencies')

  expect(await table.locator('tbody tr').count()).toBe(4)
  expect(
    await table.locator('tbody tr').first().locator('td').allTextContents(),
  ).toStrictEqual(['1', '24 B', '1', '1', '0'])
  expect(await table.locator('tbody tr').last().innerText()).toContain(
    'No measured files',
  )
  expect(await page.locator('#references').count()).toBe(0)
  await table.getByRole('link', { name: 'demo', exact: true }).click()
  const visible = page.locator('#findings tbody tr:visible')

  expect(await visible.count()).toBe(2)
  await choose(page.locator('#level'), 'error')
  expect(await visible.count()).toBe(1)
  expect(await visible.innerText()).not.toContain('demo-extra')
  expect(parse(await download(page, 'CSV'), { bom: true })).toHaveLength(2)
  await page.locator('#query').fill('mapped')
  expect(await visible.count()).toBe(0)
  await choose(page.locator('#dependency'), 'All dependencies')
  expect(await visible.innerText()).toContain('@scope/mapped')
  expect(await table.locator('tbody tr').count()).toBe(4)
})

it('traces incoming paths offline, escapes filenames and bounds cycles, branching and depth', async () => {
  const { root, outDir, file } = createProject()

  file('app.js', `require('./a${marker}');require('./a${marker}')`)
  file(`a${marker}.js`, "require('./b'); Intl.x()")
  file('b.js', `require('./a${marker}')`)
  file('many.js', "require('./last');".repeat(51))
  file('last.js', '')

  for (let i = 0; i < 101; i++) {
    file(`deep${i}.js`, `require('./deep${i + 1}')`)
  }

  file('deep101.js', '')

  run({
    root,
    outDir,
    reports: ['html'],
    reportOptions: { includeReferences: true },
  })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })

  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  await page.locator('#findings a[data-file]').first().click()
  const target = page.locator('#target')
  const status = page.locator('#trace-status')
  const paths = page.locator('#chains details')

  expect(await target.inputValue()).toBe(`a${marker}.js`)
  expect(await paths.count()).toBe(3)
  expect(await paths.first().innerText()).toContain('require · offset 0')
  expect(await paths.last().innerText()).toContain('Cycle')
  expect(await page.locator('mark').count()).toBe(0)
  await paths.first().getByRole('button', { name: 'app.js' }).click()
  expect(await status.innerText()).toContain('No incoming references')
  await target.fill('last.js')
  await target.press('Enter')
  expect(await paths.count()).toBe(50)
  expect(await status.innerText()).toContain('Results limited')
  await target.fill('deep101.js')
  await page.locator('#trace button').click()
  expect(await paths.first().innerText()).toContain('Depth limit')
  expect(await paths.locator('li').count()).toBe(101)
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true)
})

it('zooms into weighted directories, selects empty files and follows paged graph neighbors offline', async () => {
  const { root, outDir, file } = createProject()
  const imports = Array.from(
    { length: 7 },
    (_, index) => `require('./src/part${index}')`,
  ).join(';')

  file('app.js', imports)
  file('src/empty.js', '')
  file(`src/name${marker}.js`, 'x'.repeat(150))
  file('src/part0.js', "require('../app');require('../app')")

  for (let index = 1; index < 7; index++) {
    file(`src/part${index}.js`, 'x'.repeat(25))
  }

  run({
    root,
    outDir,
    reports: ['html'],
    reportOptions: { includeFileSizes: true, includeReferences: true },
  })
  const page = await browser.newPage()
  const errors: string[] = []

  page.on('pageerror', error => errors.push(error.message))
  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  const tiles = page.locator('#tiles button')
  const graph = page.locator('#graph')

  await tiles.first().click()
  const areas = await tiles.evaluateAll(nodes =>
    nodes.map(node => node.clientWidth * node.clientHeight),
  )

  expect(Number(areas[0]) / Number(areas[1])).toBeCloseTo(
    (300 + "require('../app');require('../app')".length) / imports.length,
    1,
  )
  await tiles.filter({ hasText: 'src/' }).click()
  expect(await page.locator('#map-path').innerText()).toContain(
    'Main package › src/',
  )
  expect(await tiles.count()).toBe(8)
  await choose(page.locator('#map-select'), 'src/empty.js · 0 B · 0.0%')
  expect(await page.locator('#target').inputValue()).toBe('src/empty.js')
  expect(await page.locator('mark').count()).toBe(0)
  await page.locator('#map-back').click()
  await tiles.filter({ hasText: 'app.js' }).click()
  expect(await page.locator('#focus-file').innerText()).toBe('app.js')
  expect(await graph.locator('#children path').count()).toBe(6)
  expect(await graph.locator('#parents').innerText()).toContain('require × 2')
  await graph.getByRole('button', { name: 'Next' }).click()
  await graph.getByRole('button', { name: /part6/ }).click()
  expect(await page.locator('#target').inputValue()).toBe('src/part6.js')
  expect(await graph.locator('#parents').innerText()).toContain('app.js')
  expect(errors).toStrictEqual([])
})

it('falls back to package composition without file sizes or a graph', async () => {
  const { page } = await openReport()

  await page
    .locator('#tiles button')
    .filter({ hasText: 'Main package' })
    .click()
  expect(await page.locator('#tiles').innerText()).toContain('script')
  expect(await page.locator('#map-help').innerText()).toContain(
    '--include-file-sizes',
  )
  expect(await page.locator('#graph').count()).toBe(0)
})

it('navigates directed package pairs and counts a shared main dependency once per selection', async () => {
  const { file, outDir, root } = createProject()

  file(
    'app.json',
    '{"pages":["home"],"subPackages":[{"root":"shop","pages":["start"]},{"root":"pay","pages":["start"]}]}',
  )
  file('app.js', "require('./node_modules/@team/store/index')")
  file('home.js', "require('./node_modules/@team/store/index')")
  file('home.wxml', '<view/>')
  file('node_modules/@team/store/index.js', 'run()')
  file(
    'shop/start.js',
    "require('../node_modules/@team/store/index');require('../node_modules/@team/store/index');require('../pay/start')",
  )
  file('pay/start.js', 'open()')
  run({
    root,
    outDir,
    reports: ['html'],
    reportOptions: { includeReferences: true },
  })
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  const graph = page.locator('#package-graph')

  expect(await graph.locator('.central').innerText()).toBe('Main package')
  expect(await graph.locator('.incoming').innerText()).toContain(
    '2 refs · 1 file · 5 B',
  )
  await graph.locator('.incoming button').click()
  expect(await page.locator('#package-root').innerText()).toBe('shop')
  expect(await graph.locator('.outgoing button').count()).toBe(2)
  await choose(page.locator('#package-root'), 'pay')
  expect(await graph.locator('.incoming').innerText()).toContain('shop')
  const rootSelect = graph.getByRole('combobox', { name: 'Package root' })

  await rootSelect.press('Enter')
  await page.locator('[role=option]:focus').waitFor()
  await page.keyboard.press('Home')
  await page
    .getByRole('option', { name: 'Main package' })
    .and(page.locator(':focus'))
    .waitFor()
  await page.keyboard.press('Enter')
  expect(await graph.locator('.central').innerText()).toBe('Main package')
  expect(await page.locator('select:visible').count()).toBe(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('link', { name: 'Package dependencies' }).click()
  expect(
    await graph
      .locator('.scroll')
      .evaluate(element => element.scrollWidth <= element.clientWidth),
  ).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  )
  await choose(page.locator('#module'), '@team/store')
  expect(await page.locator('#source-total').innerText()).toBe('1 file · 5 B')
  const rows = page.locator('#sources tbody tr:visible')

  expect(await rows.innerText()).toContain('app, home')
  await choose(page.locator('#entry'), 'home')
  expect(await rows.count()).toBe(1)
  await rows.locator('a').click()
  expect(await page.locator('#target').inputValue()).toBe(
    'node_modules/@team/store/index.js',
  )
})

it('filters diagnostics and CSV by exact rule or per-target compatibility result', async () => {
  const { file, outDir, root } = createProject()

  file('app.js', '[1].at(0);[2].at(0);document.title')
  run({
    root,
    outDir,
    reports: ['html'],
    targets: { chrome: '80', ios: '16' },
    rules: { 'js/array-at': 'error' },
  })
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  const visible = page.locator('#findings tbody tr:visible')
  const rule = page
    .locator('#distribution tbody tr')
    .filter({ hasText: 'js/array-at' })

  expect(await rule.locator('td').allTextContents()).toStrictEqual([
    'js/array-at',
    '2',
    '0',
    '0',
    '2',
  ])
  await rule.locator('a').click()
  expect(await visible.count()).toBe(2)
  await choose(page.locator('#level'), 'warn')
  expect(await visible.count()).toBe(0)
  await choose(page.locator('#level'), 'All severities')
  const chrome = page
    .locator('#compatibility tbody tr')
    .filter({ hasText: 'chrome 80' })
  const ios = page
    .locator('#compatibility tbody tr')
    .filter({ hasText: 'ios 16' })

  expect(await chrome.locator('td').nth(1).innerText()).toBe('2')
  await ios.locator('td').last().locator('a').click()
  expect(await visible.count()).toBe(2)
  expect(parse(await download(page, 'CSV'), { bom: true })).toHaveLength(3)
  await choose(page.locator('#summary-filter'), 'All rules and targets')
  expect(await visible.count()).toBe(3)
})

it('bounds graph suggestions and treemap ranges while keeping every file reachable', async () => {
  const { root, outDir, file } = createProject()
  const names = Array.from(
    { length: 250 },
    (_, i) => `part${String(i).padStart(3, '0')}`,
  )

  file('app.js', names.map(name => `require('./${name}')`).join(';'))

  for (const name of names) {
    file(`${name}.js`, 'items.at(1)')
  }

  run({
    root,
    outDir,
    reports: ['html'],
    reportOptions: { includeFileSizes: true, includeReferences: true },
  })
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  expect(await page.locator('#paths option').count()).toBe(100)
  await page.locator('#target').fill('PART249')
  expect(await page.locator('#paths option').allTextContents()).toStrictEqual([
    'part249.js',
  ])
  const tiles = page.locator('#tiles button')

  await tiles.first().click()
  expect(await tiles.count()).toBeLessThanOrEqual(100)
  await tiles.last().click()
  await tiles.filter({ hasText: 'part249.js' }).click()
  expect(await page.locator('#focus-file').innerText()).toBe('part249.js')
  await page.locator('#query').fill('PART249')
  expect(await page.locator('#findings tbody tr:visible').count()).toBe(1)
  await page.locator('#query').clear()
  expect(await page.locator('#findings tbody tr:visible').count()).toBe(250)
})

it('shows escaped source context alongside generated positions and filters by code origin', async () => {
  const { root, outDir, file } = createProject()

  file('app.js', 'Intl.x()')
  file(
    'app.js.map',
    JSON.stringify({
      version: 3,
      sources: ['src/home.ts'],
      mappings: 'AACA',
      sourcesContent: ['before\nIntl.x("</pre><script>")\nafter'],
    }),
  )
  file('vendor.js', 'document.title\n//# sourceMappingURL=maps/vendor.map')
  file(
    'maps/vendor.map',
    JSON.stringify({
      version: 3,
      sources: ['../node_modules/demo/index.ts'],
      mappings: 'AAAA',
    }),
  )
  run({ root, outDir, reports: ['html'] })
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  const origin = page.getByRole('combobox', { name: 'Code origin' })
  const rows = page.locator('#findings tbody tr:visible')

  await choose(origin, 'Application')
  expect(await rows.count()).toBe(1)
  expect(await rows.textContent()).toContain('Source src/home.ts:2:1')
  expect(await rows.textContent()).toContain('Generated app.js:1:1')
  expect(await rows.locator('.source-context').textContent()).toBe(
    '  1 | before\n> 2 | Intl.x("</pre><script>")\n  3 | after',
  )
  await choose(origin, 'Dependencies')
  expect(await rows.count()).toBe(1)
  expect(await rows.textContent()).toContain('node_modules/demo/index.ts:1:1')
  expect(await download(page, 'CSV')).not.toContain('src/home.ts')
  await choose(origin, 'All origins')
  expect(await rows.count()).toBe(2)
})

it('shows migration constraints and projections in the offline suggestions table', async () => {
  const { root, outDir, file } = createProject()

  file('app.json', '{"subPackages":[{"root":"shop","pages":["index"]}]}')
  file('shop/index.js', "require('../lib')")
  file('lib.js', 'abc')
  run({
    root,
    outDir,
    reports: ['html'],
    reportOptions: { includeReferences: true },
    rules: { 'wechat/package-size': ['error', { maxBytes: 19 }] },
  })
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  const table = page.getByRole('table', { name: 'Optimization suggestions' })

  expect(await table.innerText()).toContain('blocked')
  expect(await table.innerText()).toContain(
    'shop 17 B → 20 B / 19 B (1 B over budget)',
  )
  expect(await table.innerText()).toContain('Total unchanged')
})

it('displays ignore counts and treats reasons as plain text', async () => {
  const { root, outDir, file } = createProject()

  file('app.js', 'Intl.x')
  run({
    root,
    outDir,
    reports: ['html'],
    extends: [],
    rules: { 'js/no-intl': 'error' },
    ignores: [
      { files: ['app.js'], rules: ['js/no-intl'], expires: '2001-01-01' },
      { files: ['*.js'], rules: ['js/no-intl'], reason: '<b>Legacy</b>' },
    ],
  })
  const page = await browser.newPage()

  onTestFinished(() => page.close())
  await page.goto(
    pathToFileURL(join(root, 'reports/mp-doctor/index.html')).href,
  )
  const audit = page.locator('#ignores')

  expect(await audit.innerText()).toContain('Ignored 1')
  expect(await audit.innerText()).toContain('expired · js/no-intl')
  expect(await audit.innerText()).toContain('<b>Legacy</b>')
  expect(await audit.locator('b').count()).toBe(0)
})

it('filters offline trend rows without interpreting build labels as markup', async () => {
  const { root, file, cli } = createProject()
  const args = ['trend', '--by', 'commit', '--html']

  for (const [name, code] of Object.entries({
    first: 'Intl.x()',
    last: 'document.title',
  })) {
    file('app.js', code)
    const scan = cli(
      'mp',
      '--report-dir',
      name,
      '-r',
      'json',
      '--fail-on',
      'never',
      '--build-commit',
      '<em>revision</em>',
    )

    expect(scan.status).toBe(0)
    args.push(`${name}/report.json`)
  }

  const result = cli(...args)
  const path = join(root, 'history.html')

  expect(result.status).toBe(0)
  writeFileSync(path, result.stdout)
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 390, height: 840 },
  })

  onTestFinished(() => page.close())
  await page.goto(pathToFileURL(path).href)
  await expectReportLogo(page)
  expect(await page.locator('em').count()).toBe(0)
  expect(await page.locator('.column span').first().textContent()).toBe(
    '<em>revision</em>',
  )
  const rows = page
    .locator('section')
    .filter({ hasText: 'Issues' })
    .locator('tbody tr:visible')

  expect(await rows.count()).toBe(3)
  await page.getByRole('searchbox').fill('resolved')
  expect(await rows.count()).toBe(1)
  expect(await rows.first().textContent()).toContain('js/no-intl')
  await page.getByRole('searchbox').clear()
  expect(await rows.count()).toBe(3)
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390)
})
