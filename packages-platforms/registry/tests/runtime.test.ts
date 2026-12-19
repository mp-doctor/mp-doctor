import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { core, createProject, wechat } from '#testing'
import { buildProbes, projects } from '../../../scripts/probe/build'
import { importSamples } from '../../../scripts/probe/import'
import { runtimeSupport } from '../../_shared/runtime'

interface Page {
  data: { result: string; status: string }
  onLoad(): void
  confirmDevice(): void
  copy(): void
}

function execute(
  source: string,
  host: string,
  info: Record<string, string>,
  globals: Record<string, unknown> = {},
) {
  let page: Page | undefined
  const clipboard = vi.fn<(options: Record<string, unknown>) => void>()
  const api = {
    getSystemInfoSync: () => info,
    getDeviceInfo: () => info,
    getAppBaseInfo() {
      return {
        version: info['version'],
        SDKVersion: '2.1.0',
      }
    },
    SDKVersion: '2.1.0',
    setClipboardData: clipboard,
    setClipboard: clipboard,
  }

  runInNewContext(source, {
    [host]: api,
    ...globals,
    Page(options: Page) {
      page = Object.assign(options, {
        setData(data: Page['data']) {
          Object.assign(options.data, data)
        },
      })
    },
  })

  if (!page) {
    throw new Error('Missing page')
  }

  page.onLoad()
  const initial = page.data.result

  page.confirmDevice()
  page.copy()

  return {
    field: host === 'my' ? 'text' : 'data',
    initial,
    result: page.data.result,
    clipboard,
  }
}

const info = {
  platform: 'ios',
  system: 'iOS 18.2',
  version: '10.1.0',
  appName: 'Douyin',
  model: 'sample-phone',
  deviceId: 'private',
}

it.each(projects)(
  'runs the generated %s logic layer and exports only device data',
  (platform, host, template, tap) => {
    const { outDir, file } = createProject()

    buildProbes(outDir)
    const read = (name: string) =>
      readFileSync(join(outDir, platform, name), 'utf8')
    const fetch = vi.fn<typeof globalThis.fetch>()
    const { initial, result, clipboard, field } = execute(
      read('index.js'),
      host,
      info,
      {
        fetch,
        TextEncoder,
        TextDecoder,
        URL,
        AbortController,
        structuredClone,
      },
    )

    expect(read(`index.${template}`)).toContain(`${tap}="confirmDevice"`)
    expect(initial).toContain('unconfirmed')
    expect(result).not.toContain('sample-phone')
    expect(result).not.toContain('private')
    expect(fetch).not.toHaveBeenCalled()
    expect(clipboard).toHaveBeenCalledWith(
      expect.objectContaining({ [field]: result }),
    )

    file('db.json', '[]')
    file('sample.json', result)
    const samples = importSamples(
      join(outDir, 'db.json'),
      [join(outDir, 'sample.json')],
      false,
    )

    expect(samples).toMatchObject([
      {
        platform,
        os: 'ios',
        sdk: '2.1.0',
        system: '18.2',
        client: '10.1.0',
        checks: {
          WeakRef: 'pass',
          AggregateError: 'pass',
          fetch: 'pass',
          TextEncoder: 'pass',
          TextDecoder: 'pass',
          AbortController: 'pass',
          URL: 'pass',
          structuredClone: 'pass',
        },
      },
    ])
  },
)

it('isolates broken APIs and rejects simulator, unconfirmed and invalid records atomically', () => {
  const { outDir, file } = createProject()

  buildProbes(outDir)
  const source = readFileSync(join(outDir, 'mp-qq/index.js'), 'utf8')
  const { initial, result } = execute(source, 'qq', info, {
    TextEncoder: class {
      encode() {
        throw new Error('Unavailable')
      }
    },
    URL: {},
    TextDecoder,
  })
  const simulator = execute(source, 'qq', { ...info, model: 'Simulator' })
  const db = join(outDir, 'db.json')
  const sample = join(outDir, 'device.json')
  const bad = join(outDir, 'bad.json')

  file('db.json', '[]')
  file('device.json', result)
  expect(importSamples(db, [sample], false)).toMatchObject([
    {
      checks: {
        TextEncoder: 'error',
        URL: 'invalid',
        fetch: 'absent',
        TextDecoder: 'pass',
      },
    },
  ])

  for (const input of [
    initial,
    simulator.result,
    result.replace('2.1.0', ''),
    result.replace('"ios"', '"devtools"'),
    result.replace('"pass"', '"maybe"'),
    result.replace('{', '{"deviceId":"private",'),
  ]) {
    file('bad.json', input)
    expect(() => importSamples(db, [sample, bad], true)).toThrow(
      'Invalid device sample',
    )
    expect(readFileSync(db, 'utf8')).toBe('[]')
  }
})

it('merges matching mobile observations only for the sampled SDK and retains conflicts', () => {
  const { outDir, file } = createProject()
  const db = join(outDir, 'db.json')
  const input = join(outDir, 'input.json')
  const checks = {
    TextEncoder: 'absent',
    TextDecoder: 'pass',
    URL: 'error',
    structuredClone: 'invalid',
    fetch: 'pass',
    AbortController: 'pass',
  }
  const ios = {
    schema: 1,
    environment: 'device',
    platform: 'mp-weixin',
    sdk: '2.1.0',
    system: '18',
    client: '8.0',
    os: 'ios',
    checks,
  }
  const android = { ...ios, system: '14', os: 'android' }

  file('db.json', '[]')
  file(
    'input.json',
    JSON.stringify([
      ios,
      ios,
      { ...android, sdk: '2.1.1' },
      { ...android, platform: 'mp-qq' },
    ]),
  )
  const incomplete = importSamples(db, [input], true)

  expect(incomplete).toHaveLength(3)
  expect(runtimeSupport('mp-weixin', incomplete)).toStrictEqual({
    '2.1.0': {},
    '2.1.1': {},
  })
  file('input.json', JSON.stringify(android))
  const samples = importSamples(db, [input], true)

  expect(importSamples(db, [input], true)).toStrictEqual(samples)
  expect(runtimeSupport('mp-weixin', samples)['2.1.0']).toStrictEqual({
    'js/text-encoder': 'unsupported',
    'js/text-decoder': 'supported',
    'js/fetch': 'supported',
    'js/abort-controller': 'supported',
  })
  file(
    'input.json',
    JSON.stringify({ ...ios, checks: { ...checks, TextDecoder: 'absent' } }),
  )
  const revised = runtimeSupport('mp-weixin', importSamples(db, [input], true))

  expect(revised['2.1.0']).not.toHaveProperty('js/text-decoder')
  expect(revised['2.1.0']?.['js/text-encoder']).toBe('unsupported')
})

it('keeps published requirements ahead of sampled evidence and never extrapolates', () => {
  const { outDir, file } = createProject()
  const globalSamples = {
    '2.1.0': {
      'js/text-encoder': 'unsupported',
      'js/text-decoder': 'supported',
      'js/fetch': 'supported',
    },
  } as const
  const adapter = { ...wechat, host: { ...wechat.host!, globalSamples } }
  const scan = (version: string) =>
    core.analyze(adapter, { outDir, targets: { wechatBaseLibrary: version } })
      .findings

  file('app.js', 'new TextEncoder()\nnew TextDecoder()\nfetch(url)')
  expect(scan('2.1.0')).toMatchObject([
    {
      rule: 'js/text-encoder',
      confidence: 'medium',
      line: 1,
      column: 5,
      status: 'unsupported',
      support: { wechatBaseLibrary: { version: null, status: 'unsupported' } },
    },
    {
      rule: 'js/text-decoder',
      line: 2,
      column: 5,
      status: 'supported',
      severity: 'info',
    },
    { rule: 'js/fetch', line: 3, column: 1, status: 'unsupported' },
  ])
  expect(scan('2.1.1').map(item => item.status)).toStrictEqual([
    'unknown',
    'unknown',
    'unsupported',
  ])
})

it('prefers WeChat base information and excludes other ByteDance hosts', () => {
  const { outDir } = createProject()

  buildProbes(outDir)
  const source = (platform: string) =>
    readFileSync(join(outDir, platform, 'index.js'), 'utf8')
  const { result } = execute(source('mp-weixin'), 'wx', {
    ...info,
    SDKVersion: '1.0.0',
  })
  const other = execute(source('mp-toutiao'), 'tt', {
    ...info,
    appName: 'Toutiao',
  })

  expect(result).toContain('"sdk":"2.1.0"')
  expect(other.result).toContain('"environment":"other-host"')
})

it('combines exact device checks with browser targets and keeps older samples separate', () => {
  const { file, outDir } = createProject()
  const row = {
    schema: 2,
    environment: 'device',
    platform: 'mp-weixin',
    sdk: '2.1.0',
    os: 'ios',
    checks: { WeakRef: 'absent', AggregateError: 'pass' },
  }
  const android = { ...row, os: 'android' }
  const legacy = { ...android, schema: 1, checks: { fetch: 'absent' } }

  expect(runtimeSupport('mp-weixin', [row, legacy])['2.1.0']).toStrictEqual({})
  const globalSamples = runtimeSupport('mp-weixin', [row, legacy, android])

  expect(globalSamples['2.1.0']).toStrictEqual({
    'js/weak-ref': 'unsupported',
    'js/aggregate-error': 'supported',
  })
  file('app.js', 'new WeakRef({})')
  const adapter = { ...wechat, host: { ...wechat.host!, globalSamples } }

  expect(
    core.analyze(adapter, {
      outDir,
      targets: { wechatBaseLibrary: '2.1.0', chrome: '128' },
    }).findings,
  ).toMatchObject([
    {
      rule: 'js/weak-ref',
      line: 1,
      column: 5,
      status: 'unsupported',
      support: {
        wechatBaseLibrary: { status: 'unsupported', version: null },
        chrome: { status: 'supported' },
      },
    },
  ])
})
