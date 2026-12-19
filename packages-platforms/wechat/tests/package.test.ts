import { Buffer } from 'node:buffer'
import { expect, it } from 'vitest'
import { createProject, analyze } from '#testing'

it('resolves subpackage references and skips uni-app page registration code', () => {
  const { outDir, file } = createProject()

  file(
    'app.json',
    JSON.stringify({
      pages: ['main'],
      subPackages: [
        { root: 'sub', pages: ['page'] },
        { root: 'isolated', pages: [], independent: true },
      ],
    }),
  )
  file(
    'app.js',
    'Math||(Promise.resolve().then(()=>require("./sub/page.js")));require("./sub/page")',
  )
  file('sub/page.js', 'require("../app")')
  file(
    'sub/page.wxml',
    '<image src="/logo.webp"/><image src="{{url}}"/><include src="./missing.wxml"/>',
  )
  file('isolated/page.js', 'require("../app")')
  file('logo.webp', '123')
  file('main.js', '')
  file('main.json', '{"usingComponents":{"foo":"./missing"}}')
  const report = analyze({ outDir, maxPackageBytes: 2 })

  expect(report.packages['sub']).toBeGreaterThan(30)
  expect(
    report.findings
      .filter(item => item.rule === 'wechat/cross-package')
      .map(item => item.file),
  ).toStrictEqual(['app.js', 'isolated/page.js'])
  expect(
    report.findings
      .filter(item => item.rule === 'wechat/missing-reference')
      .map(item => item.feature),
  ).toStrictEqual(['main.wxml', 'missing.js', 'sub/missing.wxml'])
  expect(
    report.findings.filter(item => item.rule === 'wechat/package-size'),
  ).toHaveLength(3)
  expect(
    report.findings.some(item => item.rule === 'wechat/no-local-webp'),
  ).toBe(true)
})

it('checks static style references and script re-exports and locates the innermost dependency', () => {
  const { outDir, file } = createProject()

  file('app.json', '{"subPackages":[{"root":"sub","pages":[]}]}')
  file(
    'app.wxss',
    `@import "./sub/base.wxss";@import url("./missing.wxss");
  view{background:url('/sub/icon.png?v=1');mask-image:url(#id);src:url(https://example.org/a),url(data:image/png;base64,AA)}`,
  )
  file('app.js', 'export * from "./sub/lib";export {x} from "./missing"')
  file('sub/icon.png', '')
  file('sub/base.wxss', '')
  file('sub/lib.js', '')
  file('node_modules/parent/node_modules/@scope/child/index.js', 'Intl.x')
  const { findings } = analyze({ outDir })

  expect(
    findings
      .filter(i => i.rule === 'wechat/cross-package')
      .map(i => i.feature)
      .toSorted(),
  ).toStrictEqual(['sub/base.wxss', 'sub/icon.png', 'sub/lib.js'])
  expect(
    findings
      .filter(i => i.rule === 'wechat/missing-reference')
      .map(i => i.feature),
  ).toStrictEqual(['missing', 'missing.wxss'])
  expect(findings.find(i => i.feature === 'Intl')?.dependency).toBe(
    '@scope/child',
  )
})

it('resolves excluded files and enforces the main package limit in UTF-8 bytes', () => {
  const { outDir, file } = createProject()
  const script = 'require("./shared"); /* UTF-8 check ✓ */'
  const size = Buffer.byteLength(script)
  const options = { outDir, exclude: ['shared/**'] }

  file('app.js', script)
  file('shared/index.js', 'document.title')
  expect(analyze({ ...options, maxPackageBytes: size })).toMatchObject({
    files: 1,
    packages: { '': size },
    findings: [],
    failed: false,
  })
  expect(analyze({ ...options, maxPackageBytes: size - 1 })).toMatchObject({
    findings: [{ rule: 'wechat/package-size', package: '', severity: 'error' }],
    failed: true,
  })
})

it('checks static import() calls across subpackages and skips dynamic paths and external modules', () => {
  const { outDir, file } = createProject()

  file(
    'app.json',
    JSON.stringify({
      subpackages: [
        { root: 'a/', pages: [] },
        { root: 'b', pages: [] },
      ],
    }),
  )
  file(
    'a/main.js',
    'import("../b/lib"); import("./missing"); import(name); import("pkg")',
  )
  file('b/lib/index.js', '')
  const { findings } = analyze({ outDir })

  expect(
    findings.filter(item => item.rule === 'js/dynamic-import'),
  ).toHaveLength(4)
  expect(
    findings.filter(item => item.rule !== 'js/dynamic-import'),
  ).toMatchObject([
    { rule: 'wechat/cross-package', package: 'a', feature: 'b/lib/index.js' },
    { rule: 'wechat/missing-reference', package: 'a', feature: 'a/missing' },
  ])
})
