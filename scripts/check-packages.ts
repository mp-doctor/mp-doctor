import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  copyFileSync,
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import * as v from 'valibot'
import workspace from '../package.json' with { type: 'json' }

/**
 * Published packages must share a version and point exports and executables to files inside the package.
 */
const manifest = v.object({
  name: v.string(),
  version: v.literal(workspace.version),
  engines: v.object({ node: v.literal(workspace.engines.node) }),
  repository: v.object({
    url: v.literal('git+https://github.com/mp-doctor/mp-doctor.git'),
    directory: v.string(),
  }),
  type: v.literal('module'),
  main: v.string(),
  types: v.string(),
  publishConfig: v.object({ access: v.literal('public') }),
  exports: v.record(
    v.string(),
    v.union([v.string(), v.object({ types: v.string(), default: v.string() })]),
  ),
  bin: v.optional(v.record(v.string(), v.string()), {}),
  dependencies: v.record(v.string(), v.string()),
})

/**
 * Package directories can differ from npm names, especially for platform adapters.
 */
const sourceManifest = v.object({
  name: v.string(),
  private: v.optional(v.boolean(), false),
})

/**
 * Use the checked tarballs for both direct and transitive workspace dependencies.
 */
const tarballs: Record<string, string> = {}

for (const manifestPath of globSync('packages*/*/package.json')) {
  const source = v.parse(
    sourceManifest,
    JSON.parse(readFileSync(manifestPath, 'utf8')),
  )

  if (source.private) {
    continue
  }

  const { name } = source
  const path = `.artifacts/${name.replace('@', '').replace('/', '-')}-${workspace.version}.tgz`
  const files = new Set(
    execFileSync('tar', ['-tzf', path], { encoding: 'utf8' }).split(/\r?\n/),
  )
  const raw = execFileSync('tar', ['-xOf', path, 'package/package.json'], {
    encoding: 'utf8',
  })
  const pkg = v.parse(manifest, JSON.parse(raw))

  // Public adapter declarations should let users install only the bundlers their projects use.
  if (name === '@mp-doctor/unplugin') {
    const declarations = [...files].filter(file => file.endsWith('.d.mts'))
    const types = execFileSync('tar', ['-xOf', path, ...declarations], {
      encoding: 'utf8',
    })

    assert.doesNotMatch(
      types,
      /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](?:unplugin|webpack|@rspack\/core|vite|rollup|rolldown|esbuild|bun)['"]/,
    )
  }

  assert.equal(pkg.name, name)
  assert.equal(
    pkg.repository.directory,
    dirname(manifestPath).replaceAll('\\', '/'),
  )
  assert.deepEqual(pkg.exports['.'], { types: pkg.types, default: pkg.main })
  assert.equal(pkg.exports['./package.json'], './package.json')
  assert(!Object.hasOwn(tarballs, name), `Duplicate package: ${name}`)
  tarballs[name] = `file:${resolve(path)}`
  const entries = Object.values(pkg.exports).flatMap(value =>
    typeof value === 'string' ? [value] : [value.types, value.default],
  )

  for (const entry of [
    'README.md',
    'README.zh-CN.md',
    'LICENSE',
    ...entries,
    ...Object.values(pkg.bin),
  ]) {
    assert(
      files.has(`package/${entry.replace(/^\.\//, '')}`),
      `${name} is missing ${entry}`,
    )
  }

  for (const [dependency, version] of Object.entries(pkg.dependencies)) {
    assert.doesNotMatch(version, /^(workspace|catalog):/)

    if (dependency.startsWith('@mp-doctor/')) {
      assert.equal(version, workspace.version)
    }
  }
}

/**
 * Match the bundler version used by the workspace integration tests.
 */
const esbuild = v.parse(
  v.object({ version: v.string() }),
  JSON.parse(
    readFileSync(
      'packages/mp-doctor/node_modules/esbuild/package.json',
      'utf8',
    ),
  ),
)

/**
 * Install outside the repository so missing published files cannot resolve through workspace links.
 * @param manager - Installer under test.
 * @param packages - Checked public package names and their local archives.
 */
function checkConsumer(
  manager: 'npm' | 'pnpm',
  packages: Record<string, string>,
) {
  const cwd = mkdtempSync(join(tmpdir(), 'mp-doctor-consumer-'))

  try {
    writeFileSync(
      join(cwd, 'package.json'),
      JSON.stringify({
        private: true,
        type: 'module',
        packageManager: workspace.packageManager,
        dependencies: { ...packages, esbuild: esbuild.version },
      }),
    )

    if (manager === 'pnpm') {
      writeFileSync(
        join(cwd, 'pnpm-workspace.yaml'),
        [
          'overrides:',
          ...Object.entries(packages).map(
            ([name, path]) =>
              `  ${JSON.stringify(name)}: ${JSON.stringify(path)}`,
          ),
          '',
        ].join('\n'),
      )
    }

    for (const file of ['exports.json', 'consumer.ts']) {
      copyFileSync(join('packages/mp-doctor/tests', file), join(cwd, file))
    }

    execFileSync(
      manager,
      [
        'install',
        '--ignore-scripts',
        ...(manager === 'pnpm'
          ? ['--no-frozen-lockfile', '--prefer-offline']
          : ['--no-audit', '--no-fund']),
      ],
      { cwd, stdio: 'inherit' },
    )
    execFileSync(process.execPath, ['consumer.ts', ...Object.keys(packages)], {
      cwd,
      stdio: 'inherit',
    })
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

checkConsumer('pnpm', tarballs)
checkConsumer('npm', tarballs)
