import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { BuildScanResult } from '@mp-doctor/types'
import { rspack } from '@rspack/core'
import { build as esbuild, context } from 'esbuild'
import { rolldown } from 'rolldown'
import { rollup } from 'rollup'
import { build } from 'vite'
import { expect, it } from 'vitest'
import webpack from 'webpack'
import { analyze, createProject } from '#testing'
import {
  defineConfig,
  esbuild as esbuildDoctor,
  rolldown as rolldownDoctor,
  rollup as rollupDoctor,
  rspack as rspackDoctor,
  vite as MpDoctor,
  webpack as webpackDoctor,
} from './helpers/plugins.ts'

it('checks extra WXSS after asynchronous Vite writes and matches the CLI report', async () => {
  const { root, file, cli } = createProject()

  writeFileSync(join(root, 'main.js'), 'globalThis.value=items.at(-1)')
  const scans: BuildScanResult[] = []

  await build({
    root,
    mode: 'development',
    configFile: false,
    logLevel: 'silent',
    build: {
      outDir: 'mp',
      minify: false,
      lib: { entry: join(root, 'main.js'), formats: ['es'], fileName: 'app' },
    },
    plugins: [
      {
        name: 'extra-wxss',
        async writeBundle() {
          await new Promise(resolveDelay => {
            setTimeout(resolveDelay, 20)
          })
          file('app.wxss', 'view{display:flex;gap:10px}')
        },
      },
      MpDoctor({
        reports: [],
        development: { reports: ['json'] },
        onScan(result) {
          scans.push(result)
        },
      }),
    ],
  })
  const report = readFileSync(
    join(root, 'reports/mp-doctor/report.json'),
    'utf8',
  )

  expect(scans[0]?.mode).toBe('development')
  expect(report).toContain('css/flex-gap')
  expect(report).toContain('js/array-at')
  const result = cli('mp', '--report', 'json', '--report-dir', 'cli')

  expect(result.status).toBe(0)
  expect(readFileSync(join(root, 'cli/report.json'), 'utf8')).toBe(report)
}, 15000)

it('checks only esbuild output on disk and saves the report before failing', async () => {
  const { root, outDir } = createProject()

  const options = {
    absWorkingDir: root,
    stdin: { contents: 'items.at(-1)' },
    logLevel: 'silent' as const,
    outfile: 'mp/app.js',
    plugins: [esbuildDoctor({ reports: ['json'], failOn: 'warn' })],
  }

  await esbuild({ ...options, write: false })
  expect(existsSync(outDir)).toBe(false)
  await expect(esbuild(options)).rejects.toThrow(/mp-doctor/)
  expect(
    readFileSync(join(root, 'reports/mp-doctor/report.json'), 'utf8'),
  ).toContain('js/array-at')
})

it('checks Rollup output only after writing and uses the parent directory for single files', async () => {
  const { root, outDir } = createProject()
  const input = join(root, 'main.js')
  const report = join(root, 'reports/mp-doctor/report.json')

  writeFileSync(input, 'globalThis.value = [1].at(0)')
  const scans: BuildScanResult[] = []
  const bundle = await rollup({
    input,
    plugins: [
      rollupDoctor({
        root,
        reports: ['json'],
        onScan(result) {
          scans.push(result)
        },
      }),
    ],
  })

  try {
    await bundle.generate({ format: 'es' })
    expect(existsSync(report)).toBe(false)
    await bundle.write({ file: join(outDir, 'app.js'), format: 'es' })
    expect(JSON.parse(readFileSync(report, 'utf8'))).toMatchObject({
      findings: [
        { file: 'app.js', rule: 'js/global-this' },
        { file: 'app.js', rule: 'js/array-at' },
      ],
    })
    await bundle.write({ file: join(outDir, 'app.js'), format: 'es' })
    await bundle.write({ file: join(root, 'other', 'app.js'), format: 'es' })
    expect(scans[1]?.comparison?.unchanged).toBe(2)
    expect(scans[2]?.stats.cacheHits).toBe(0)
    expect(scans[2]).not.toHaveProperty('comparison')
  } finally {
    await bundle.close()
  }
})

it('prefers the relative directory explicitly configured for the Rolldown plugin', async () => {
  const { root, file } = createProject()
  const input = join(root, 'main.js')

  file('app.wxss', 'view{display:flex;gap:1px}')
  writeFileSync(input, 'globalThis.value = [1].at(0)')
  const bundle = await rolldown({
    input,
    plugins: [rolldownDoctor({ root, outDir: 'mp', reports: ['json'] })],
  })

  try {
    await bundle.write({ dir: join(root, 'dist') })
    const report = join(root, 'reports/mp-doctor/report.json')

    expect(JSON.parse(readFileSync(report, 'utf8'))).toMatchObject({
      findings: [{ file: 'app.wxss', rule: 'css/flex-gap' }],
    })
  } finally {
    await bundle.close()
  }
})

function compile(
  framework: 'Webpack' | 'Rspack',
  root: string,
  outDir: string,
) {
  const config = {
    mode: 'none' as const,
    context: root,
    entry: './main.js',
    output: { path: outDir, filename: 'app.js' },
  }
  const options = defineConfig({ root, reports: ['json'] })

  return new Promise<void>((resolve, reject) => {
    function done(
      error: Error | null | undefined,
      stats?: { hasErrors(): boolean; toString(): string },
    ) {
      if (error || stats?.hasErrors() !== false) {
        reject(error ?? new Error(stats?.toString()))
      } else {
        resolve()
      }
    }

    if (framework === 'Webpack') {
      webpack({ ...config, plugins: [webpackDoctor(options)] }, done)
    } else {
      rspack({ ...config, plugins: [rspackDoctor(options)] }, done)
    }
  })
}

it.each(['Webpack', 'Rspack'] as const)(
  'scans output.path after %s writes the build',
  async framework => {
    const { root, outDir } = createProject()

    writeFileSync(join(root, 'main.js'), 'globalThis.value = [1].at(0)')
    await compile(framework, root, outDir)
    const report = join(root, 'reports/mp-doctor/report.json')

    expect(JSON.parse(readFileSync(report, 'utf8'))).toHaveProperty(
      'findings',
      expect.arrayContaining([
        expect.objectContaining({ file: 'app.js', rule: 'js/array-at' }),
      ]),
    )
  },
)

it('skips stale files on disk when esbuild compilation fails', async () => {
  const { root, file } = createProject()

  file('app.js', 'Intl.x')
  await expect(
    esbuild({
      absWorkingDir: root,
      stdin: { contents: 'const = 0' },
      logLevel: 'silent',
      outdir: 'mp',
      plugins: [esbuildDoctor({ reports: ['json'] })],
    }),
  ).rejects.toThrow(/Build failed/)
  expect(existsSync(join(root, 'reports'))).toBe(false)
})

it('writes a fresh report on repeated esbuild failures and recovers when copied files change', async () => {
  const { root, file, outDir } = createProject()
  const report = join(root, 'reports/mp-doctor/report.json')
  const options = { root, outDir, failOn: 'warn' as const }
  const project = await context({
    absWorkingDir: root,
    stdin: { contents: 'App({})' },
    logLevel: 'silent',
    outfile: 'mp/app.js',
    plugins: [esbuildDoctor({ ...options, reports: ['json'] })],
  })

  try {
    file('extra.js', 'items.at(0)')

    for (let round = 0; round < 2; round++) {
      await expect(project.rebuild()).rejects.toThrow(/mp-doctor/)
      expect(JSON.parse(readFileSync(report, 'utf8'))).toStrictEqual(
        analyze(options),
      )
      writeFileSync(report, '')
    }

    file('extra.js', 'items[0]')
    await project.rebuild()
    expect(JSON.parse(readFileSync(report, 'utf8'))).toStrictEqual(
      analyze(options),
    )
  } finally {
    await project.dispose()
  }
})
