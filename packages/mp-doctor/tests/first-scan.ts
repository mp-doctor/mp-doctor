import process from 'node:process'
import { createIncrementalAnalyzer } from '@mp-doctor/core'
import { wechat } from '@mp-doctor/platform-wechat'

const outDir = process.argv[2]

if (outDir === undefined) {
  throw new Error('Expected a build directory')
}

const start = performance.now()
const report = createIncrementalAnalyzer(wechat)({
  outDir,
  targets: { chrome: '80', ios: '13', wechatBaseLibrary: '2.0.0' },
})
const milliseconds = performance.now() - start
const peakMiB = process.resourceUsage().maxRSS / 1024

process.stdout.write(
  [milliseconds, peakMiB, report.files, report.findings.length].join(' '),
)
