import {
  analyzeBatch,
  compareReports,
  createReferenceGraph,
  defineConfig,
  findReferenceChains,
  runBatch,
} from 'mp-doctor'
import type {
  BatchReport,
  CustomRule,
  CustomRuleContext,
  PluginRuleContext,
  ReferenceChainResult,
  Report,
  ReportComparison,
} from 'mp-doctor'

const scans = [
  defineConfig({
    platform: 'mp-weixin',
    targets: { wechatBaseLibrary: '2.30.0' },
  }),
  defineConfig({
    platform: 'mp-alipay',
    targets: { alipayBaseLibrary: '2.7.0' },
  }),
] as const

analyzeBatch(scans) satisfies BatchReport
runBatch(scans, text => text.toUpperCase()) satisfies BatchReport

declare const previous: Report
declare const current: Report

compareReports(previous, current) satisfies ReportComparison
const graph = createReferenceGraph(current.references ?? [])

findReferenceChains(graph, 'app.js', {
  limit: 10,
}) satisfies ReferenceChainResult

declare const check: CustomRule['check']
declare const text: CustomRuleContext
declare const plugin: PluginRuleContext<number>

check(text)
plugin.options satisfies number
// @ts-expect-error Plugin contexts cannot be passed to text rules.
check(plugin)
