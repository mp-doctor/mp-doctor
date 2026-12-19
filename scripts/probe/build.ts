import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { join } from 'node:path'
import process from 'node:process'

/**
 * Native platform ID, global identifier, template extension and tap binding.
 */
export const projects = [
  ['mp-weixin', 'wx', 'wxml', 'bindtap'],
  ['mp-toutiao', 'tt', 'ttml', 'bindtap'],
  ['mp-alipay', 'my', 'axml', 'onTap'],
  ['mp-qq', 'qq', 'qml', 'bindtap'],
  ['mp-baidu', 'swan', 'swan', 'bindtap'],
  ['mp-xhs', 'xhs', 'xhsml', 'bindtap'],
] as const

/**
 * Keep the result visible even when the host disables clipboard access.
 * @param tap - Native event attribute for the target template.
 * @returns Standalone page markup using only built-in components.
 */
function template(tap: string) {
  return `<view style="padding: 20px; line-height: 1.6">
  <view style="font-weight: bold">MP Doctor · Runtime probe</view>
  <view>{{title}}</view>
  <view>Confirm only on a physical phone in the native client. Disable remote debugging first.</view>
  <button ${tap}="confirmDevice">I am on a physical phone</button>
  <button ${tap}="copy">Copy JSON</button>
  <view>{{status}}</view>
  <text selectable="true" style="word-break: break-all">{{result}}</text>
</view>
`
}

/**
 * Generate independent native projects without bundlers, polyfills or test IDs.
 * @param root - Directory containing one project per platform ID.
 */
export function buildProbes(root: string) {
  const source = readFileSync(
    new URL('../../playground/runtime-probe/page.ts', import.meta.url),
    'utf8',
  )

  // Emit a classic script without module wrappers or runtime helpers.
  const script = stripTypeScriptTypes(source).trimStart()

  for (const [platform, host, extension, tap] of projects) {
    const directory = join(root, platform)
    const page = script
      .replace('HOST_API', host)
      .replace('PLATFORM_ID', JSON.stringify(platform))

    mkdirSync(directory, { recursive: true })
    writeFileSync(join(directory, 'app.js'), 'App({})\n')
    writeFileSync(join(directory, 'app.json'), '{"pages":["index"]}\n')
    writeFileSync(join(directory, 'index.js'), page)
    writeFileSync(join(directory, 'index.json'), '{}\n')
    writeFileSync(join(directory, `index.${extension}`), template(tap))
  }
}

if (import.meta.main) {
  const directory = join(process.cwd(), 'output/runtime-probes')

  buildProbes(directory)
  console.log(`Generated ${projects.length} native projects in ${directory}`)
}
