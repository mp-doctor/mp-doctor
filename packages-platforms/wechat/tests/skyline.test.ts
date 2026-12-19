import { expect, it } from 'vitest'
import { analyze, core, createProject, wechat } from '#testing'

const rules = {
  'wechat/skyline-style': 'warn',
  'wechat/unsupported-selector': 'warn',
} as const

it('checks explicit Skyline layouts and selectors only in applicable WXSS files', () => {
  const { file, outDir } = createProject()

  file(
    'app.json',
    '{"renderer":"skyline","pages":["web"],"subPackages":[{"root":"sub","pages":["home"]}]}',
  )
  file('app.wxss', '.header { position: sticky }')
  file('web.json', '{"renderer":"webview"}')
  file('web.wxss', '*{display:grid}')
  file(
    'sub/home.wxss',
    '.row > *,\n  [hidden] {\n  display: GRID !important;\n  float: left;\n}',
  )
  file('sub/home.css', '*{display:grid}')
  file('card.json', '{"component":true}')
  file('card.wxss', '*{display:grid}')
  file('shared.wxss', '*{display:grid}')
  expect(analyze({ outDir, extends: [], rules }).findings).toMatchObject([
    {
      rule: 'wechat/skyline-style',
      file: 'app.wxss',
      feature: 'position: sticky',
      line: 1,
      column: 11,
    },
    {
      rule: 'wechat/unsupported-selector',
      file: 'sub/home.wxss',
      line: 1,
      column: 8,
    },
    { rule: 'wechat/unsupported-selector', line: 2, column: 3 },
    {
      rule: 'wechat/skyline-style',
      line: 3,
      column: 3,
      feature: 'display: GRID',
    },
    {
      rule: 'wechat/skyline-style',
      line: 4,
      column: 3,
      feature: 'float: left',
    },
  ])
  file('app.wxss', '.header { position: fixed }')
  file(
    'sub/home.wxss',
    '/* * {} */ .row > view { display: flex; --display: grid; display: var(--layout); content: "[hidden]" }',
  )
  expect(analyze({ outDir, extends: [], rules }).findings).toStrictEqual([])
})

it('rechecks styles after renderer changes even when page manifests are excluded', () => {
  const { file, outDir } = createProject()
  const scan = core.createIncrementalAnalyzer(wechat)
  const options = { outDir, extends: [], exclude: ['home.json'], rules }

  file('app.json', '{"pages":["home"],"renderer":"webview"}')
  file('home.wxss', '*{display:grid}')
  expect(scan(options).findings).toStrictEqual([])
  file('home.json', '{"renderer":"skyline"}')
  expect(scan(options).findings).toHaveLength(2)
  expect(scan(options)).toStrictEqual(analyze(options))
  file('home.json', '{}')
  expect(scan(options).findings).toStrictEqual([])
  file('app.json', '{"pages":["home"],"renderer":"skyline"}')
  expect(scan(options).findings).toHaveLength(2)
  expect(scan(options)).toStrictEqual(analyze(options))
})
