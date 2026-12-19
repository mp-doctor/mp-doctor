import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { build } from 'esbuild'
import { analyze, compareReports, parseReportSnapshot, run } from 'mp-doctor'
import doctor from 'mp-doctor/esbuild'
import metadata from 'mp-doctor/package.json' with { type: 'json' }

const expected: unknown = JSON.parse(readFileSync('exports.json', 'utf8'))
const actual: Record<string, string[]> = {}
const names = process.argv.slice(2)

assert.equal(names.length, 16)
await Promise.all(
  names.map(async name => {
    const module: unknown = await import(`${name}/package.json`, {
      with: { type: 'json' },
    })

    assert(typeof module === 'object' && module !== null && 'default' in module)
    const manifest = module.default

    assert(
      manifest !== null &&
        typeof manifest === 'object' &&
        'name' in manifest &&
        'exports' in manifest,
    )
    assert.equal(manifest.name, name)
    assert(manifest.exports !== null && typeof manifest.exports === 'object')
    await Promise.all(
      Object.keys(manifest.exports)
        .filter(path => path !== './package.json')
        .map(async path => {
          const entry = name + path.slice(1)
          const api: unknown = await import(entry)

          assert(api !== null && typeof api === 'object')
          actual[entry] = Object.keys(api)
        }),
    )
  }),
)

assert.deepEqual(actual, expected)
const cli = 'node_modules/.bin/mp-doctor'
const defaults: unknown = JSON.parse(
  execFileSync(cli, ['print-config'], { encoding: 'utf8' }),
)

assert.partialDeepStrictEqual(defaults, {
  platform: 'mp-weixin',
  outDir: resolve('dist/build/mp-weixin'),
  reportDir: resolve('reports/mp-doctor'),
  reports: ['console'],
  failOn: 'error',
  targets: {},
  extends: [],
})
assert.equal(
  execFileSync(cli, ['--version'], { encoding: 'utf8' }).trim(),
  metadata.version,
)
mkdirSync('mp')
writeFileSync('mp/app.js', 'App({})')
const read = (dir: string): unknown =>
  JSON.parse(readFileSync(`${dir}/report.json`, 'utf8'))

execFileSync(cli, ['mp', '--report', 'json', '--report-dir', 'cli'])
const saved = parseReportSnapshot(read('cli'))

assert.equal(saved.schemaVersion, 1)
assert.equal(saved.files, 1)
assert.deepEqual(compareReports(saved, analyze({ outDir: 'mp' })).added, [])

const report = run({
  outDir: 'mp',
  reportDir: 'api',
  reports: ['json', 'html'],
  customRules: [
    {
      id: 'custom/entry',
      feature: 'Entry',
      suggestion: 'Inspect entry.',
      check: ({ code }) => (code.startsWith('App') ? [{ offset: 0 }] : []),
    },
  ],
})

assert.deepEqual(read('api'), report)
assert.match(readFileSync('api/index.html', 'utf8'), /MP Doctor/)
assert.partialDeepStrictEqual(report.findings, [
  { rule: 'custom/entry', file: 'app.js', line: 1, column: 1 },
])

await build({
  stdin: { contents: 'App({})' },
  outfile: 'dist/app.js',
  plugins: [doctor({ reports: ['json'], reportDir: 'plugin' })],
})
assert.equal(parseReportSnapshot(read('plugin')).files, 1)
writeFileSync('mp/app.js', 'Intl.x()')
writeFileSync('invalid.json', '{')

for (const [status, args] of [
  [0, ['mp']],
  [1, ['mp', '--fail-on', 'warn']],
  [2, ['mp', '--fail-on', 'invalid']],
  [3, ['mp', '--baseline', 'invalid.json']],
] as const) {
  const result = spawnSync(cli, args, { encoding: 'utf8' })

  assert.equal(result.status, status, result.stderr)
}

process.stdout.write(
  `Verified ${names.length} installed packages, CLI, Node API, custom rules and esbuild.\n`,
)
