import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'

it('locates repeated and escaped page and component paths in their own JSON fields', () => {
  const { file, outDir } = createProject()

  file(
    'app.json',
    String.raw`{
  "title": "missing",
  "pages": [
    "missing",
    "sub/home"
  ],
  "subpackages": [
    {"root":"sub/", "pages":[
      "home",
      "m\u0069ssing"
    ]}
  ],
  "usingComponents": {
    "a": "./shared",
    "b": "./sh\u0061red"
  }
}`,
  )
  file('sub/home.js', '')
  file('sub/home.wxml', '')
  file('missing.js', '')
  file('sub/missing.wxml', '')

  expect(analyze({ outDir }).findings).toMatchObject([
    {
      rule: 'wechat/missing-reference',
      feature: 'missing.wxml',
      line: 4,
      column: 5,
    },
    { rule: 'wechat/duplicate-page', feature: 'sub/home', line: 9, column: 7 },
    {
      rule: 'wechat/missing-reference',
      feature: 'sub/missing.js',
      line: 10,
      column: 7,
    },
    {
      rule: 'wechat/missing-reference',
      feature: 'shared.js',
      line: 14,
      column: 10,
    },
    {
      rule: 'wechat/missing-reference',
      feature: 'shared.js',
      line: 15,
      column: 10,
    },
  ])
})

it('checks entry pages, local tab bar icons and preload references by root, name and main package', () => {
  const { file, outDir } = createProject()

  file(
    'app.json',
    `{
  "pages": ["home"],
  "subPackages": [{"root":"pkg/", "name":"shop", "pages":["item"]}],
  "entryPagePath": "pkg/item",
  "tabBar": {"list":[
    {"pagePath":"home", "iconPath":"/logo.png",
      "selectedIconPath": "absent.png"},
    {"pagePath":"other", "iconPath":"https://example.org/image.png"}
  ]},
  "preloadRule": {
    "home": {"packages":["shop", "pkg", "pkg/",
      "missing"]},
    "pkg/item": {"packages":["__APP__"]},
    "unknown": {"packages":["shop"]}
  }
}`,
  )
  file('logo.png', '')

  for (const page of ['home', 'pkg/item']) {
    file(`${page}.js`, '')
    file(`${page}.wxml`, '')
  }

  expect(analyze({ outDir, exclude: ['logo.png'] }).findings).toMatchObject([
    {
      rule: 'wechat/invalid-tabbar',
      feature: 'absent.png',
      line: 7,
      column: 27,
    },
    { rule: 'wechat/invalid-tabbar', feature: 'other', line: 8, column: 17 },
    {
      rule: 'wechat/invalid-preload-rule',
      feature: 'missing',
      line: 12,
      column: 7,
    },
    {
      rule: 'wechat/invalid-preload-rule',
      feature: 'unknown',
      line: 14,
      column: 5,
    },
  ])
})

it('keeps strict JSON syntax and locates the failing schema value or syntax token', () => {
  const { file, outDir } = createProject()

  file('app.json', '{\n  "subPackages": [{"root": "a", "pages": [\n    42]}]}')
  file('page.json', '{\n  "component": true,\n}')
  file('project.config.json', '{\n  "setting": {\n    "minified": 1}}')
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'parse/error', file: 'app.json', line: 3, column: 5 },
    { rule: 'parse/error', file: 'page.json', line: 3, column: 1 },
    { rule: 'parse/error', file: 'project.config.json', line: 3, column: 17 },
  ])
})

it('locates the effective project property when other keys have the same spelling', () => {
  const { file, outDir } = createProject()

  file(
    'project.config.json',
    `{
    "extra": {"minified": false},
    "setting": {"minified": true,
      "minified": false}
  }`,
  )
  expect(analyze({ outDir }).findings).toMatchObject([
    {
      rule: 'wechat/minification',
      file: 'project.config.json',
      line: 4,
      column: 7,
    },
  ])
})

it('reports a missing required field on the enclosing object', () => {
  const { file, outDir } = createProject()

  file('app.json', '{\n  "tabBar": {"list": [\n    {"text":"Home"}]}}')
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'parse/error', file: 'app.json', line: 3, column: 5 },
  ])
})

it('rejects arrays in project settings and preload dictionaries', () => {
  const { file, outDir } = createProject()

  file('app.json', '{"preloadRule":[]}')
  file('project.config.json', '{"setting":[]}')
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'parse/error', file: 'app.json', line: 1, column: 16 },
    { rule: 'parse/error', file: 'project.config.json', line: 1, column: 12 },
  ])
  file('app.json', '{"preloadRule":{}}')
  file('project.config.json', '{"setting":{}}')
  expect(analyze({ outDir }).findings).toStrictEqual([])
})
