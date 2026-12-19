import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createProject } from '#testing'

it('records build labels and renders local history independently of config', () => {
  const { file, cli, root } = createProject()
  const args = ['trend']

  for (const version of ['1.10', '1.9', '1.11']) {
    file('a&mark.js', 'document.title')
    const result = cli(
      'mp',
      '--fail-on',
      'never',
      '-r',
      'json',
      '--report-dir',
      `${version}-report`,
      '--build-version',
      version,
      '--build-time',
      '2026-01-01T00:00:00Z',
      '--build-commit',
      '00123',
      '--include-file-sizes',
    )

    expect(result.status).toBe(0)
    args.push(`${version}-report/report.json`)
  }

  writeFileSync(
    join(root, 'mp-doctor.config.ts'),
    'throw new Error("Unexpected load")',
  )
  const result = cli(...args, '--by', 'version', '--json')

  expect(result.status).toBe(0)
  expect(JSON.parse(result.stdout)).toMatchObject({
    builds: [
      { label: '1.9', build: { commit: '00123' }, hasFileSizes: true },
      { label: '1.10' },
      { label: '1.11' },
    ],
  })
  expect(cli(...args).stdout).toContain('a&mark.js:1:1')
  const html = cli(...args, '--html').stdout

  expect(html).toContain('a&amp;mark.js')
  expect(html).not.toContain('a&mark.js')
  expect(cli(...args, '--html', '--json').status).toBe(2)
  expect(cli(...args, '--by', 'invalid').status).toBe(2)
  expect(cli(...args, 'missing.json').stderr).toContain('missing.json')
})

it('shares build metadata across batch reports and rejects local timestamps', () => {
  const { cli, file } = createProject()

  file('app.js', 'Intl.x()')
  const batch = cli(
    'batch',
    'mp-weixin',
    'mp-alipay',
    '--out-dir',
    'mp',
    '--fail-on',
    'never',
    '--report-dir',
    'batch',
    '-r',
    'json',
    '--build-commit',
    'abc',
  )

  expect(batch.status).toBe(0)

  for (const platform of ['mp-weixin', 'mp-alipay']) {
    const path = `batch/${platform}/report.json`
    const result = cli('trend', path, path, '--by', 'commit')

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('abc')
  }

  expect(cli('mp', '--build-time', '2026-01-01T00:00:00').status).toBe(2)
})
