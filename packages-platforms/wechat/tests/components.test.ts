import { expect, it } from 'vitest'
import { core, createProject, wechat } from '#testing'

it('checks local and global components and refreshes related configuration after edits', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const scan = () =>
    rebuild({
      outDir,
      extends: [],
      rules: { 'wechat/invalid-component': 'error' },
    }).findings

  file(
    'app.json',
    '{"usingComponents":{"card":"/ui/card","placeholder":"view"}}',
  )
  file(
    'pages/home.json',
    '{\n"usingComponents":{"card":"../ui/card","external":"plugin://demo/card"}}',
  )
  expect(scan()).toMatchObject([
    {
      file: 'app.json',
      rule: 'wechat/invalid-component',
      line: 1,
      column: 28,
      feature: 'Missing component script ui/card.js',
    },
    {
      file: 'pages/home.json',
      rule: 'wechat/invalid-component',
      line: 2,
      column: 27,
    },
  ])
  file('ui/card.js', 'Component({})')
  expect(scan()[0]?.feature).toContain('ui/card.json')
  file('ui/card.json', '{"component":false}')
  expect(scan()[0]?.relatedLocations).toMatchObject([
    { file: 'ui/card.json', line: 1, column: 14 },
  ])
  file('ui/card.json', '{"component":true}')
  expect(scan()[0]?.feature).toContain('ui/card.wxml')
  file('ui/card.wxml', '<view/>')
  expect(scan()).toStrictEqual([])
})

it('resolves template imports, generic bindings, fallback tags and local overrides', () => {
  const { outDir, file } = createProject()
  const rebuild = core.createIncrementalAnalyzer(wechat)
  const scan = () =>
    rebuild({
      outDir,
      extends: [],
      rules: { 'wechat/unused-component': 'warn' },
    }).findings

  file('app.json', '{"usingComponents":{"card":"/global","shared":"/shared"}}')
  file(
    'home.json',
    '{\n"usingComponents":{"card":"./local","row":"./row","slot":"./slot","loading":"./loading","ext":"plugin://demo/card"},"componentPlaceholder":{"card":"loading"}}',
  )
  file(
    'home.wxml',
    '<include src="./part.wxml"/><list generic:item="slot"/><card/>',
  )
  file('part.wxml', '<import src="./nested.wxml"/><shared/>')
  file('nested.wxml', '<row/><include src="./part.wxml"/>')
  expect(scan()).toMatchObject([
    {
      rule: 'wechat/unused-component',
      file: 'app.json',
      line: 1,
      column: 21,
      feature: 'card',
    },
  ])
  file('other.wxml', '<card/>')
  file('nested.wxml', '<!-- <row/> --><wxs>var tag = "<row/>"</wxs>')
  expect(scan()).toMatchObject([
    {
      rule: 'wechat/unused-component',
      file: 'home.json',
      line: 2,
      column: 37,
      feature: 'row',
    },
  ])
  file('nested.wxml', '<row/>')
  expect(scan()).toStrictEqual([])
})
