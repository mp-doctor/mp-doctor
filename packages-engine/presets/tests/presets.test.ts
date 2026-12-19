import type { MpDoctorOptions } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { createProject, analyze, core, wechat } from '#testing'

it('preserves rule selection and automatic downgrades across preset names, objects, and exported configs', () => {
  const { file, outDir } = createProject()

  file('app.js', 'Intl.x; wx.getWindowInfo()')
  const options: MpDoctorOptions = {
    outDir,
    targets: { wechatBaseLibrary: '3.0.0' },
    failOn: 'warn',
    extends: ['wechat/recommended'],
  }
  const expected = core.analyze(wechat, options)
  const { config, presets } = core.resolveConfig(wechat, options)

  expect(expected).toMatchObject({
    failed: false,
    findings: [
      {
        rule: 'wechat/api-version',
        line: 1,
        column: 12,
        severity: 'info',
        status: 'supported',
      },
    ],
  })
  expect(
    core.analyze(wechat, {
      ...options,
      extends: [structuredClone(presets['wechat/recommended']!)],
    }),
  ).toStrictEqual(expected)
  expect(core.analyze(wechat, config)).toStrictEqual(expected)

  for (const overrides of [
    { extends: ['wechat/strict'] },
    { rules: { 'wechat/api-version': 'warn' } },
    { extends: [] },
    { extends: ['recommended'], rules: { 'js/no-intl': 'off' } },
  ] satisfies MpDoctorOptions[]) {
    const original = { ...options, ...overrides }
    const resolved = core.resolveConfig(wechat, original)

    expect(core.analyze(wechat, resolved.config)).toStrictEqual(
      core.analyze(wechat, original),
    )
  }
})

it('configures the performance preset, package size options, and guarded APIs independently', () => {
  const { outDir, file } = createProject()

  file('a.png', '1234')
  file('app.js', 'if(wx.getWindowInfo) wx.getWindowInfo()')
  expect(
    analyze({
      outDir,
      extends: ['performance'],
      rules: { 'mp/asset-size': ['warn', { maxBytes: 3 }] },
    }).findings,
  ).toMatchObject([{ rule: 'mp/asset-size', line: 1, column: 1 }])
  expect(
    analyze({
      outDir,
      rules: {
        'wechat/api-version': ['warn', { ignoreGuarded: true }],
        'wechat/package-size': ['error', { maxBytes: 2 }],
      },
    }).findings,
  ).toMatchObject([
    { rule: 'wechat/package-size', file: '.', line: 1, column: 1 },
  ])
  expect(() =>
    analyze({ outDir, rules: { 'mp/asset-size': ['warn', { maxBytes: 0 }] } }),
  ).toThrow('mp/asset-size')
  expect(() =>
    analyze({ outDir, rules: { 'js/no-intl': ['warn', {}] } }),
  ).toThrow('js/no-intl')
})

it.each([
  ['recommended', 'warn', true, 'info'],
  ['all', 'warn', true, 'info'],
  ['strict', 'error', false, 'error'],
] as const)(
  'includes custom rules but keeps plugin rules opt-in for %s',
  (preset, severity, downgrade, effective) => {
    const { file, outDir } = createProject()
    const customRules = [
      {
        id: 'custom/check' as const,
        feature: 'Marker',
        suggestion: 'Remove the marker.',
        check: () => [{ offset: 0, guarded: true }],
      },
    ]
    const plugins = {
      team: {
        rules: {
          check: {
            meta: {
              name: 'check',
              description: 'Marker',
              category: 'quality',
              suggestion: 'Remove the marker.',
            },
            create: () => ({}),
          },
        },
      },
    }
    const options = { outDir, customRules, plugins, extends: [preset] }
    const { config } = core.resolveConfig(wechat, options)

    expect(config.rules['custom/check']).toBe(severity)
    expect(config.autoDowngrade.includes('custom/check')).toBe(downgrade)
    expect(config.rules['team/check']).toBeUndefined()
    const explicit = { ...options, rules: { 'team/check': 'error' as const } }
    const snapshot = core.resolveConfig(wechat, explicit).config

    expect(snapshot.rules['team/check']).toBe('error')
    expect(config).not.toHaveProperty('customRules')
    expect(config).not.toHaveProperty('plugins')
    file('app.js', 'marker')
    expect(analyze({ ...snapshot, customRules, plugins })).toStrictEqual(
      analyze(explicit),
    )
    expect(analyze({ ...config, customRules, plugins })).toStrictEqual(
      analyze(options),
    )
    expect(analyze(options).findings).toMatchObject([
      { rule: 'custom/check', line: 1, column: 1, severity: effective },
    ])
  },
)

it('selects release checks, size audits and legacy compatibility independently', () => {
  const { outDir, file } = createProject()

  file('app.js', 'items.at(0)')
  file('debug.map', '{}')
  file('logo.png', '1234')

  const scan = (preset: string) =>
    analyze({
      outDir,
      extends: [preset],
      targets: { chrome: '60' },
      maxPackageBytes: 1,
    }).findings
  const release = scan('production')

  expect(release).toContainEqual(
    expect.objectContaining({
      rule: 'mp/source-map-in-package',
      file: 'debug.map',
      line: 1,
      column: 1,
    }),
  )
  expect(release).toContainEqual(
    expect.objectContaining({
      rule: 'wechat/package-size',
      file: '.',
      line: 1,
      column: 1,
    }),
  )
  expect(release.map(item => item.rule)).not.toContain('js/array-at')
  expect(scan('legacy')).toMatchObject([
    { rule: 'js/array-at', file: 'app.js', line: 1, column: 7 },
  ])
  const { presets } = core.resolveConfig(wechat)

  expect(presets['production']?.rules).toHaveProperty(
    'wechat/missing-reference',
  )
  expect(presets['production']?.rules).toHaveProperty(
    'wechat/invalid-entry-page',
  )
  expect(presets['size']?.rules).toMatchObject({
    'mp/duplicate-asset': 'warn',
    'mp/duplicate-dependency': 'warn',
    'mp/unused-asset': 'warn',
  })
  expect(presets['size']?.rules).not.toHaveProperty('wechat/missing-reference')
  expect(presets['legacy']?.rules).toHaveProperty('wechat/api-version')
  expect(presets['recommended']?.rules).not.toHaveProperty(
    'mp/duplicate-dependency',
  )
})
