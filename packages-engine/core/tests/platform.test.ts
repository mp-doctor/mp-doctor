import { analyze as inspect, resolvePlatform } from '@mp-doctor/core'
import type { PlatformAdapter } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { createProject, analyze } from '#testing'

const adapter: PlatformAdapter = {
  name: 'demo',
  target: 'demoBaseLibrary',
  defaultOutDir: 'mp',
  extensions: { scripts: ['.demo'], templates: ['.tpl'] },
  host: {
    global: 'demo',
    probe: 'has',
    versions: { ping: '2' },
    rule: 'demo/api',
  },
  rules: {
    'demo/api': {
      meta: {
        name: 'api',
        category: 'compatibility',
        description: 'Demo',
        suggestion: 'Update the version.',
      },
    },
  },
  setup() {
    return {
      owner: () => 'pkg',
      inspect(input, emit) {
        if (input.kind === 'template') {
          emit('demo/api', 1)
        }
      },
      end(sizes, collect) {
        if (sizes.has('pkg')) {
          collect('pkg')('demo/api', 0)
        }
      },
    }
  },
}

it('isolates file types, host APIs, subpackages, hooks, and base libraries by platform', () => {
  const { root, file } = createProject()

  file('app.json', '{"pages":["missing"]}')
  file('a.demo', 'if (demo.has("ping")) demo.ping(); wx.getWindowInfo()')
  file('b.wxs', 'Intl.x')
  file('c.webp', 'abc')
  file('d.js', 'Intl.x')
  file('e.tpl', 'test')
  expect(
    inspect(adapter, { root, targets: { demoBaseLibrary: '1' } }),
  ).toMatchObject({
    platform: 'demo',
    findings: [
      {
        file: 'a.demo',
        rule: 'demo/api',
        feature: 'demo.ping',
        status: 'unsupported',
        support: { demoBaseLibrary: { version: '2' } },
        guarded: true,
        package: 'pkg',
        line: 1,
        column: 28,
      },
      { file: 'd.js', rule: 'js/no-intl', line: 1, column: 1 },
      { file: 'e.tpl', rule: 'demo/api', column: 2 },
      { file: 'pkg', rule: 'demo/api', column: 1 },
    ],
  })
  expect(() => analyze({ root, platform: 'demo' })).toThrow('Unknown platform')
})

it('rejects arrays in platform dictionaries', () => {
  for (const entry of [
    { extensions: [] },
    { rules: [] },
    { presets: [] },
    { host: { ...adapter.host, versions: [] } },
    { host: { ...adapter.host, globalVersions: [] } },
    { host: { ...adapter.host, globalSamples: { '1.0': [] } } },
  ]) {
    // @ts-expect-error Exercise untyped platform registrations.
    expect(() => resolvePlatform({ ...adapter, ...entry })).toThrow(
      'Expected a JSON object',
    )
  }
})
