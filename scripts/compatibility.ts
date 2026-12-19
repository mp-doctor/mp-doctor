import { createHash } from 'node:crypto'
import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import typings from 'miniprogram-api-typings/package.json' with { type: 'json' }
import { format } from 'oxfmt'
import * as v from 'valibot'
import catalog from './catalog.json' with { type: 'json' }
import previous from './compatibility.json' with { type: 'json' }

/**
 * Source directories for the reviewed tables and the corresponding host global.
 * Xiaohongshu publishes selected articles listed in scripts/xhs.ts.
 */
const sources = {
  wechat: [
    'wx',
    `https://www.npmjs.com/package/miniprogram-api-typings/v/${typings.version}`,
    'https://developers.weixin.qq.com/miniprogram/dev/component/',
  ],
  douyin: [
    'tt',
    'https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/api/overview',
    'https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/component/overview/',
  ],
  alipay: ['my', 'https://github.com/AlipayDocs/open-docs/tree/main/mini'],
  qq: [
    'qq',
    'https://q.qq.com/wiki/develop/miniprogram/API/',
    'https://q.qq.com/wiki/develop/miniprogram/component/',
  ],
  baidu: ['swan', 'https://devforum.cdn.bcebos.com/mbdma/docs_file/nav.json'],
  xhs: ['xhs', 'https://miniapp.xiaohongshu.com/doc/'],
} as const

/**
 * Read the released JSON files without importing any build output.
 * @param name - Adapter directory.
 * @returns API, component and migration entries for the adapter.
 */
function tables(name: string) {
  const root = `packages-platforms/${name}/src/data`
  const read = (file: string): unknown =>
    JSON.parse(readFileSync(`${root}/${file}.json`, 'utf8'))
  const version = v.pipe(v.string(), v.regex(/^\d+(?:\.\d+){1,3}$/))
  const versions = v.record(v.string(), version)

  if (name === 'wechat') {
    return {
      apis: v.parse(versions, read(name)),
      components: v.parse(v.object({ versions }), read('wxml')).versions,
      deprecated: v.parse(
        v.record(v.string(), v.looseObject({ since: version })),
        read('deprecated'),
      ),
    }
  }

  return {
    ...v.parse(v.object({ apis: versions, components: versions }), read(name)),
    deprecated: {},
  }
}

/**
 * Distinguish hand-written call examples from the generated registry matrix.
 * @param name - Platform directory.
 * @param host - Host identifier in fixture code.
 * @returns Canonical direct and factory call names seen literally in platform tests.
 */
function examples(name: string, host: string) {
  const calls = new Set<string>()

  for (const file of globSync(
    `packages-platforms/${name}/tests/**/*.test.ts`,
  )) {
    for (const [, owner, method, member] of readFileSync(file, 'utf8').matchAll(
      /\b(\w+)\.(\w+)\([^()\n]*\)(?:\.(\w+)\()?/g,
    )) {
      if (owner !== host || method === undefined) {
        continue
      }

      calls.add(method)

      if (member !== undefined) {
        calls.add(`${method}().${member}`)
      }
    }
  }

  return calls
}

/**
 * Validate published thresholds and report gaps only within reviewed indexes.
 * @param name - Platform directory.
 * @param host - Host global used in test fixtures.
 * @returns Reproducible inventory with separate lists for both gap types.
 */
function inventory(name: string, host: string) {
  const data: {
    apis: Record<string, string>
    components: Record<string, string>
    deprecated: Record<string, { since: string }>
  } = tables(name)
  const index = new Map<string, string[]>(Object.entries(catalog)).get(name)
  const apis = Object.keys(data.apis)
  const components = Object.keys(data.components)
  const tested = examples(name, host)
  const missingVersion =
    index?.filter(key => !Object.hasOwn(data.apis, key)) ?? null
  const missingExample = apis.filter(key => !tested.has(key))
  const digest = createHash('sha256')
    .update(JSON.stringify({ data, index }))
    .digest('hex')

  return {
    apis,
    components,
    missingVersion,
    missingExample,
    counts: {
      apis: apis.length,
      instances: apis.filter(key => key.includes('().')).length,
      deprecated: Object.keys(data.deprecated).length,
      components: components.length,
      tags: components.filter(key => !key.includes('.')).length,
      events: components.filter(key => key.includes('.bind:')).length,
      missingVersion: missingVersion?.length ?? null,
      missingExample: missingExample.length,
      digest,
    },
  }
}

/**
 * Record the review date only when the underlying tables or directory change.
 */
const file = 'scripts/compatibility.json'
/**
 * Previous inventory retained for offline validation.
 */
const records = new Map<string, { digest: string; updatedAt: string }>(
  Object.entries(previous),
)
/**
 * Detailed lists stay outside the published packages.
 */
const details = new Map<string, ReturnType<typeof inventory>>()
/**
 * Compact summary checked into source control.
 */
const summary = Object.fromEntries(
  Object.entries(sources).map(([name, [host, ...urls]]) => {
    const result = inventory(name, host)

    details.set(name, result)
    const old = records.get(name)
    const updatedAt =
      old?.digest === result.counts.digest
        ? old.updatedAt
        : new Date().toISOString().slice(0, 10)

    console.log(
      name,
      result.counts.apis,
      'APIs,',
      result.counts.components,
      'component features,',
      result.counts.missingVersion ?? 'unknown',
      'missing versions,',
      result.counts.missingExample,
      'without literal examples',
    )

    return [name, { sources: urls, updatedAt, ...result.counts }]
  }),
)

mkdirSync('output', { recursive: true })
writeFileSync(
  'output/compatibility.json',
  `${JSON.stringify(Object.fromEntries(details), null, 2)}\n`,
)

if (process.argv.includes('--update')) {
  const result = await format(file, JSON.stringify(summary, null, 2), {
    printWidth: 80,
  })

  if (result.errors.length) {
    throw new Error('Cannot format compatibility inventory')
  }

  writeFileSync(file, result.code)
} else if (JSON.stringify(summary) !== JSON.stringify(previous)) {
  throw new Error(
    'Compatibility inventory changed. Run pnpm compat:diff and review before pnpm compat:update.',
  )
}
