import { expect, it } from 'vitest'
import { createProject, analyze, defineConfig, core } from '#testing'

it('shares filtering, locations, severity, and baselines while isolating custom rules per scan', () => {
  const { root, outDir, file } = createProject()

  file('pkg/demo.js', '"😀";\n  debug()')
  file('pkg/ignore.js', 'debug()')
  file('pkg/logo.png', 'debug()')
  file('app.json', '{"subpackages":[{"root":"pkg","pages":[]}]}')
  const options = defineConfig({
    root,
    outDir,
    exclude: ['**/ignore.js'],
    targets: { ios: '15' },
    rules: { 'custom/debug': 'error' },
    customRules: [
      {
        id: 'custom/debug',
        feature: 'Debug call',
        suggestion: 'Remove the debug call.',
        check({ file: filename, code, package: pkg, targets }) {
          return Array.from(code.matchAll(/debug/g), match => ({
            offset: match.index,
            feature: `${filename} ${pkg} ${targets.ios}`,
          }))
        },
      },
    ],
  })
  const result = analyze(options)

  expect(result.failed).toBe(true)
  expect(result.findings).toMatchObject([
    {
      feature: 'pkg/demo.js pkg 15',
      package: 'pkg',
      line: 2,
      column: 3,
      severity: 'error',
      rule: 'custom/debug',
    },
  ])
  expect(analyze({ ...options, updateBaseline: true }).failed).toBe(false)
  expect(
    analyze({ ...options, baseline: 'mp-doctor.baseline.json' }).summary
      .existing,
  ).toBe(1)
  expect(analyze({ outDir }).findings).toHaveLength(0)
  expect(() => analyze({ outDir, rules: { 'custom/debug': 'off' } })).toThrow(
    'Unknown rule',
  )
})

it('rejects duplicate or unknown rules and invalid offsets and skips disabled callbacks', () => {
  const { outDir, file } = createProject()

  file('app.js', '')
  const rule = {
    id: 'custom/check' as const,
    feature: 'Check',
    suggestion: 'Fix the issue.',
    check() {
      return [{ offset: 1 }]
    },
  }

  expect(() => analyze({ outDir, customRules: [rule, rule] })).toThrow(
    'Duplicate rule',
  )
  expect(() => analyze({ outDir, customRules: [rule] })).toThrow(
    /custom\/check.*app.js/,
  )
  expect(
    analyze({ outDir, customRules: [rule], rules: { 'custom/check': 'off' } })
      .findings,
  ).toHaveLength(0)
  expect(() =>
    analyze({ outDir, rules: Object.fromEntries([['js/wrong', 'off']]) }),
  ).toThrow('Unknown rule')
})

it('uses UTF-16 offsets at EOF and honors explicit severity for guarded custom rules', () => {
  const { outDir, file } = createProject()

  file('card.wxml', '\uFEFF<view/>\r\n😀')
  const options = defineConfig({
    outDir,
    customRules: [
      {
        id: 'custom/end',
        feature: 'End of file',
        suggestion: 'Add a trailing newline.',
        check({ code }) {
          return [{ offset: code.length, guarded: true, confidence: 'medium' }]
        },
      },
    ],
  })

  expect(analyze(options).findings).toMatchObject([
    {
      feature: 'End of file',
      line: 2,
      column: 3,
      confidence: 'medium',
      guarded: true,
      severity: 'info',
    },
  ])
  expect(
    analyze({ ...options, rules: { 'custom/end': 'error' } }),
  ).toMatchObject({
    failed: true,
    findings: [{ severity: 'error' }],
  })
})

it('preserves the original error, rule name, and file path when a custom rule throws', () => {
  const { outDir, file } = createProject()
  const cause = new Error('Failed to read marker')

  file('pages/home.js', '')
  const options = defineConfig({
    outDir,
    customRules: [
      {
        id: 'custom/check',
        feature: 'Marker',
        suggestion: 'Fix the marker.',
        check() {
          throw cause
        },
      },
    ],
  })

  let failure: unknown

  try {
    analyze(options)
  } catch (error) {
    failure = error
  }

  expect(core.isScanError(failure)).toBe(true)
  expect(core.isScanError(cause)).toBe(false)
  expect(failure).toHaveProperty('cause', cause)
  expect(failure).toHaveProperty(
    'message',
    expect.stringMatching(
      /custom\/check.*pages\/home\.js.*Failed to read marker/,
    ),
  )
})
