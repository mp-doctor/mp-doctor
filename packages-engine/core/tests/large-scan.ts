import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { analyze, createIncrementalAnalyzer } from '@mp-doctor/core'
import { wechat } from '@mp-doctor/platform-wechat'
import { createReferenceGraph } from '@mp-doctor/rule-sdk'
import { createRunner, parseFile } from '@mp-doctor/rule-sdk/runtime'
import { createAnalyzer, rules as definitions } from '@mp-doctor/rules'
import type { Report } from '@mp-doctor/types'

const outDir = process.argv[2]

assert(outDir !== undefined)
const options = {
  outDir,
  reportOptions: { includeFileSizes: true, includeReferences: true },
}
const rss = () => Math.round(process.memoryUsage.rss() / 1024 / 1024)
const rebuild = createIncrementalAnalyzer(wechat)
const samples: object[] = []

function sample(scenario: string, config = options) {
  return rebuild(config, (report, { stats }) => {
    const start = performance.now()
    const length = JSON.stringify(report).length
    const reportMs = performance.now() - start

    assert(length > 0)
    assert.equal(
      Object.values(stats.cacheMisses).reduce((sum, n) => sum + n, 0),
      stats.analyzedFiles,
    )
    assert.equal(
      stats.cacheHits + stats.analyzedFiles + stats.skippedFiles,
      report.files,
    )

    if (scenario === 'unchanged') {
      assert(stats.cacheHits > 0)
    }

    if (scenario === 'single') {
      assert.equal(stats.cacheMisses.content, 1)
    }

    if (scenario === 'shared') {
      assert((stats.cacheMisses.dependency ?? 0) > 0)
    }

    if (scenario === 'config') {
      assert.equal(stats.cacheHits, 0)
    }

    globalThis.gc?.()
    samples.push({
      scenario,
      ...stats,
      timings: { ...stats.timings, report: reportMs },
      ms: Math.round(stats.durationMs),
      rssMiB: rss(),
      heapMiB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
      hits: stats.cacheHits,
    })
  })
}

const skip = () => undefined

function stages(report: Report) {
  const files = report.sizeAnalysis?.fileSizes ?? []
  const references = report.references ?? []
  const context = {
    files: new Set(files.map(item => item.file)),
    targets: report.targets,
    read: (name: string) => readFileSync(join(options.outDir, name), 'utf8'),
    options: () => undefined,
    maxPackageBytes: undefined,
  }
  const setup = {
    platform: wechat.name,
    targets: report.targets,
    options: undefined,
  }
  const cycles = createRunner(
    'mp/circular-dependency',
    definitions['mp/circular-dependency'],
    setup,
    skip,
  )
  const size = createRunner(
    'mp/large-script',
    definitions['mp/large-script'],
    { ...setup, options: { maxBytes: 512000 } },
    skip,
  )
  const visit = createAnalyzer(context, wechat, {})
  let read = 0
  let parse = 0
  let rules = 0

  for (const item of files) {
    const start = performance.now()
    const code = context.read(item.file)
    const loaded = performance.now()
    const parsed = parseFile({
      filename: item.file,
      code,
      kind: item.kind,
      size: item.bytes,
      package: item.package,
    })
    const ready = performance.now()

    size.beforeFile?.(parsed, skip)

    if (visit.kinds?.includes(item.kind) !== false) {
      visit(parsed, skip, skip)
    }

    rules += performance.now() - ready
    parse += ready - loaded
    read += loaded - start
  }

  const start = performance.now()
  const graph = createReferenceGraph(references)

  cycles.references?.(graph)
  const indexed = performance.now()
  const json = JSON.stringify(report)
  const end = performance.now()

  assert(graph.incoming.size && json.length)

  return {
    read: Math.round(read),
    parse: Math.round(parse),
    rules: Math.round(rules),
    graph: Math.round(indexed - start),
    json: Math.round(end - indexed),
  }
}

const initial = rss()
const start = performance.now()
const full = analyze(wechat, options)
const fullMs = Math.round(performance.now() - start)

assert.deepEqual(sample('cold'), full)

for (let i = 0; i < 3; i++) {
  assert.deepEqual(sample('unchanged'), full)
}

writeFileSync(
  join(outDir, 'shop0/p0.js'),
  "require('../shared');Page({data:{id:42}})",
)
const changed = sample('single')

assert.deepEqual(changed, analyze(wechat, options))
writeFileSync(join(outDir, 'shared.js'), 'module.exports=2')
assert.deepEqual(sample('shared'), analyze(wechat, options))
const config = { ...options, targets: { chrome: '100' } }

assert.deepEqual(sample('config', config), analyze(wechat, config))
const scanPeakMiB = Math.round(process.resourceUsage().maxRSS / 1024)
const stagesMs = stages(changed)

process.stdout.write(
  JSON.stringify({
    files: full.files,
    fullMs,
    initialMiB: initial,
    samples,
    scanPeakMiB,
    stagesMs,
  }),
)
