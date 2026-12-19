import { expect, it } from 'vitest'
import { createProject, analyze } from '#testing'

it('counts encoded data URL bytes in text files and raw bytes for files at the budget boundary', () => {
  const { outDir, file } = createProject()

  file('a.wxs', '"✓"')
  file('b.wxss', 'a{}')
  file(
    'c.wxml',
    '<image src="data:image/png;base64,AAAA"/>\n<image src="data:image/png;base64,AAAAAQ=="/>',
  )
  file('d.json', '{"image":"data:;BASE64,AAAAAQ=="}')
  file('e.png', 'data:;base64,AAAAAQ==')
  file('f.js.MAP', '{}')
  file('ignored.map', '{}')
  const options = {
    outDir,
    exclude: ['ignored.map'],
    extends: ['performance'],
    rules: {
      'mp/large-script': ['warn', { maxBytes: 4 }],
      'mp/large-style': ['warn', { maxBytes: 3 }],
      'mp/large-inline-asset': ['warn', { maxBytes: 4 }],
    } as const,
  }

  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'mp/large-script',
      file: 'a.wxs',
      line: 1,
      column: 1,
      feature: '5 B > 4 B',
    },
    {
      rule: 'mp/large-inline-asset',
      file: 'c.wxml',
      line: 2,
      column: 13,
      feature: '8 B > 4 B',
    },
    { rule: 'mp/large-inline-asset', file: 'd.json', line: 1, column: 11 },
    { rule: 'mp/source-map-in-package', file: 'f.js.MAP', line: 1, column: 1 },
  ])
})
