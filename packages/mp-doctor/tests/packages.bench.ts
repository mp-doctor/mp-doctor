import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

function packageProject() {
  const { file, outDir } = createProject()
  const pages = Array.from({ length: 50 }, (_, index) => `page${index}`)
  const subPackages = Array.from({ length: 20 }, (_, index) => ({
    root: `shop${index}`,
    pages,
  }))

  file('app.json', JSON.stringify({ pages: ['home'], subPackages }))
  file('home.js', "require('./shared')")
  file('home.wxml', '<view/>')
  file('shared.js', 'module.exports = 1')

  for (const { root } of subPackages) {
    for (const page of pages) {
      const path = `${root}/${page}`

      file(`${path}.js`, "require('../shared');Page({})")
      file(`${path}.json`, '{}')
      file(`${path}.wxml`, '<view class="card">Product</view>')
      file(`${path}.wxss`, '.card{color:red}')
    }
  }

  const options = {
    outDir,
    reportOptions: { includeFileSizes: true, includeReferences: true },
  }
  const rebuild = core.createIncrementalAnalyzer(wechat)
  let edit = 0

  return {
    full: () => analyze(options),
    cached: () => rebuild(options),
    changed() {
      edit = 1 - edit
      file('shop0/page0.js', `require('../shared');Page({data:{id:${edit}}})`)

      return rebuild(options)
    },
  }
}

for (const scenario of ['full', 'cached', 'changed'] as const) {
  it(`20 subpackages and 1000 pages: ${scenario}`, async ({ bench }) => {
    const scans = packageProject()
    const initial = scans.cached()

    expect(initial.files).toBe(4004)
    expect(initial.sizeAnalysis?.fileSizes).toHaveLength(4004)
    expect(initial.sizeAnalysis?.packageReferences).toHaveLength(20)
    expect(scans[scenario]()).toStrictEqual(scans.full())
    await bench(scenario, () => {
      scans[scenario]()
    }).run({ warmupIterations: 1, warmupTime: 50, iterations: 5, time: 500 })
  }, 60000)
}
