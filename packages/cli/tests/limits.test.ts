import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'

function createComparison() {
  const { file, outDir, root, cli } = createProject()

  file('app.js', 'App({})')
  const before = analyze({ outDir })

  file('app.js', 'document.title; Intl.x()')
  const after = analyze({ outDir, rules: { 'js/no-intl': 'error' } })

  writeFileSync(
    join(root, 'a.json'),
    JSON.stringify({ ...before, packages: { '': 10240, shop: 100 } }),
  )
  writeFileSync(
    join(root, 'b.json'),
    JSON.stringify({
      ...after,
      packages: { '': 11264, shop: 103, 'new|<tag>': 4 },
    }),
  )
  const args = ['compare', 'a.json', 'b.json']

  return {
    cli,
    args,
  }
}

it('checks inclusive counts and byte growth without mixing output formats', () => {
  const { cli, args } = createComparison()
  const allowed = [
    '--max-new-errors',
    '1',
    '--max-new-warnings',
    '1',
    '--max-main-growth',
    '10%',
    '--max-subpackage-growth',
    '4B',
    '--max-total-growth',
    '1031',
  ]

  expect(cli(...args, ...allowed).status).toBe(0)
  const strict = [
    '--max-new-errors=0',
    '--max-new-warnings',
    '0',
    '--max-main-growth',
    '0.5KB',
    '--max-subpackage-growth',
    '3%',
    '--max-total-growth',
    '1KiB',
  ]
  const result = cli(...args, ...strict, '--json')

  expect(result.status).toBe(1)
  expect(JSON.parse(result.stdout)).toMatchObject({
    checks: [
      { actual: 1, limit: 0, passed: false },
      { actual: 1, limit: 0, passed: false },
      { actual: 1024, limit: 512, passed: false },
      { actual: 3, limit: 3, passed: true },
      { actual: 4, limit: 0, passed: false },
      { actual: 1031, limit: 1024, passed: false },
    ],
  })
  const md = cli(...args, ...strict, '--markdown')

  expect(md.status).toBe(1)
  expect(md.stdout).toContain('new&#124;&lt;tag&gt;')
  expect(md.stdout).toContain('| New errors | 1 | 0 | FAIL |')
  expect(cli(...args, ...strict, '--html').stdout).toContain('new|&lt;tag&gt;')
  expect(cli(...args, ...strict).stdout).toContain('FAIL')
})

it('rejects conflicting output formats and invalid comparison limits', () => {
  const { cli, args } = createComparison()

  for (const flags of [
    ['--markdown', '--json'],
    ['--max-main-growth', '-1'],
    ['--max-new-errors', '1.1'],
    ['--max-total-growth', '2XB'],
    ['--max-subpackage-growth', 'Infinity'],
    ['--max-subpackage-growth=shop=1', '--max-subpackage-growth=1e3'],
  ]) {
    expect(cli(...args, ...flags).status).toBe(2)
  }
})

it('distinguishes scan failures from invalid options and quality failures', () => {
  const { root, outDir, cli, file } = createProject()

  mkdirSync(outDir)
  expect(cli('mp').status).toBe(3)
  file('app.js', 'Intl.x()')
  expect(cli('mp', '--fail-on', 'warn').status).toBe(1)
  writeFileSync(
    join(root, 'mp-doctor.config.ts'),
    "export default {rules:{'bad/rule':'error'}}",
  )
  expect(cli('mp').status).toBe(2)
})

it('separates severity changes from added risks and treats shrinkage as passing', () => {
  const { root, outDir, file, cli } = createProject()

  file('app.js', 'Intl.x()')
  const before = analyze({ outDir })
  const after = analyze({ outDir, rules: { 'js/no-intl': 'error' } })

  writeFileSync(
    join(root, 'previous.json'),
    JSON.stringify({ ...before, packages: { '': 100, removed: 10 } }),
  )
  writeFileSync(
    join(root, 'current.json'),
    JSON.stringify({ ...after, packages: { '': 99 } }),
  )
  const result = cli(
    'compare',
    'previous.json',
    'current.json',
    '--max-new-errors',
    '0',
    '--max-total-growth',
    '0%',
    '--max-subpackage-growth',
    '0',
    '--json',
  )

  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout)).toMatchObject({
    checks: [
      { actual: 0, passed: true },
      { actual: -10, passed: true },
      { actual: -11, passed: true },
    ],
    changed: [{ current: { severity: 'error' } }],
  })
})

it('applies defaults and exact growth overrides independently to each inventory', () => {
  const { cli, root } = createProject()

  function save(name: string, bytes: number) {
    writeFileSync(
      join(root, name),
      JSON.stringify({
        platform: 'demo',
        targets: {},
        files: 2,
        packages: { '': 10, shop: bytes },
        findings: [],
        sizeAnalysis: {
          fileSizes: [
            { file: 'a=b.js', bytes },
            { file: 'app.js', bytes },
          ],
          dependencies: [{ name: '@scope/pkg', bytes }],
        },
      }),
    )
  }

  save('old.json', 100)
  save('new.json', 110)
  const args = [
    'compare',
    'old.json',
    'new.json',
    '--json',
    '--max-file-growth',
    '9',
    '--max-file-growth',
    'a=b.js=10%',
    '--max-dependency-growth',
    '@scope/pkg=9%',
    '--max-subpackage-growth',
    '0',
    '--max-subpackage-growth',
    'shop=10',
  ]
  const run = cli(...args)

  expect(run.status).toBe(1)
  expect(JSON.parse(run.stdout)).toMatchObject({
    checks: [
      { metric: 'Subpackage shop growth (B)', limit: 10, passed: true },
      { metric: 'File a=b.js growth (B)', actual: 10, limit: 10, passed: true },
      { metric: 'File app.js growth (B)', limit: 9, passed: false },
      {
        metric: 'Dependency @scope/pkg growth (B)',
        actual: 10,
        limit: 9,
        passed: false,
      },
    ],
  })
  expect(cli(...args, '--max-file-growth', 'a=b.js=3').status).toBe(2)
  expect(cli(...args, '--max-subpackage-growth', '5').status).toBe(2)
  expect(cli(...args, '--max-dependency-growth', '=3').status).toBe(2)
  expect(
    cli(
      'compare',
      'old.json',
      'new.json',
      '--max-file-growth=10',
      '--max-dependency-growth=10%',
    ).status,
  ).toBe(0)
})

it('rejects missing inventories and checks newly emitted paths against a zero base', () => {
  const { cli, root } = createProject()
  const report = {
    platform: 'demo',
    targets: {},
    files: 0,
    packages: {},
    findings: [],
  }
  const save = (name: string, data: unknown) =>
    writeFileSync(join(root, name), JSON.stringify(data))

  save('legacy.json', report)
  save('old.json', {
    ...report,
    sizeAnalysis: { fileSizes: [], dependencies: [] },
  })
  save('new.json', {
    ...report,
    files: 1,
    sizeAnalysis: {
      fileSizes: [{ file: 'new.js', bytes: 1 }],
      dependencies: [{ name: 'tiny', bytes: 1 }],
    },
  })

  for (const flag of ['--max-file-growth', '--max-dependency-growth']) {
    expect(cli('compare', 'legacy.json', 'new.json', flag, '0').status).toBe(2)
    expect(cli('compare', 'old.json', 'old.json', flag, 'bad').status).toBe(2)
    expect(cli('compare', 'old.json', 'new.json', flag, '5%').status).toBe(1)
    expect(cli('compare', 'new.json', 'old.json', flag, '0').status).toBe(0)
  }
})
