import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'

it('distinguishes disconnected route cycles from tab and subpackage entry paths', () => {
  const { file, outDir } = createProject()
  const app =
    '{"pages":["home","tab","a","b"],"tabBar":{"list":[{"pagePath":"tab"}]},"subPackages":[{"root":"sub","pages":["next"]}]}'
  const options = {
    outDir,
    extends: [],
    rules: { 'mp/unused-page': 'warn' } as const,
  }

  file('app.json', app)

  for (const page of ['home', 'tab', 'a', 'b', 'sub/next']) {
    file(`${page}.js`, '')
    file(`${page}.wxml`, '')
  }

  file('tab.js', "wx.navigateTo({url:'/sub/next'})")
  file('a.wxml', '<navigator url="/b"/>')
  file('b.wxml', '<navigator url="/a"/>')
  expect(analyze(options).findings).toMatchObject(
    ['a', 'b'].map(feature => ({
      rule: 'mp/unused-page',
      feature,
      file: 'app.json',
      line: 1,
      column: app.indexOf(`"${feature}"`) + 1,
    })),
  )
  file('sub/next.wxml', '<navigator url="/a"/>')
  expect(analyze(options).findings).toStrictEqual([])
})

it('respects dynamic class prefixes, script tokens, negations and unrestricted bindings', () => {
  const { file, outDir } = createProject()
  const options = {
    outDir,
    extends: [],
    rules: { 'mp/unused-style': 'warn' } as const,
  }

  file('app.wxss', '.box:not(.hidden),.active,.tag-red{}\n .absent{}')
  file('home.wxml', '<view hover-class="box" class="tag-{{color}}"/>')
  file('home.js', "use('active')")
  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'mp/unused-style',
      file: 'app.wxss',
      line: 2,
      column: 2,
      feature: '.absent',
    },
  ])
  file('other.wxml', '<view class="{{classes}}"/>')
  expect(analyze(options).findings).toStrictEqual([])
})

it('compares scoped manifest versions and excludes empty scripts and nested metadata', () => {
  const { file, outDir } = createProject()

  file('miniprogram_npm/@team/a/package.json', '{"version":"1.2.0"}')
  file(
    'node_modules/b/node_modules/@team/a/package.json',
    '{"version":"2.0.0"}',
  )
  file(
    'node_modules/b/node_modules/@team/a/demo/package.json',
    '{"version":"3.0.0"}',
  )
  file('app.js', ' ')
  file('empty.js', ' ')
  file('a.js', 'run()')
  file('b.js', 'run()')
  expect(analyze({ outDir }).findings).toStrictEqual([])
  expect(analyze({ outDir, extends: ['size'] }).findings).toMatchObject([
    {
      rule: 'mp/duplicate-script',
      file: 'b.js',
      line: 1,
      column: 1,
      relatedLocations: [{ file: 'a.js' }],
    },
    {
      rule: 'mp/multiple-dependency-versions',
      file: 'miniprogram_npm/@team/a/package.json',
      line: 1,
      column: 1,
      feature: '@team/a (1.2.0, 2.0.0)',
    },
  ])
})

it('follows reachable dynamic navigation, shares and external subpackage entries', () => {
  const { file, outDir } = createProject()
  const app =
    '{"pages":["index","shared","sale/a","sale/b","dead"],"subPackages":[{"root":"sub","pages":["entry","child"]}]}'

  file('app.json', app)

  for (const page of [
    'index',
    'shared',
    'sale/a',
    'sale/b',
    'dead',
    'sub/entry',
    'sub/child',
  ]) {
    file(`${page}.js`, 'Page({})')
    file(`${page}.wxml`, '<view/>')
  }

  file(
    'index.js',
    "Page({onShareAppMessage(){return {path:'/shared?id='+id}},open(){wx.navigateTo({url:`/sale/${id}`});wx.navigateToMiniProgram({appId:'other',path:'/dead'})}})",
  )
  file('sub/entry.wxml', '<navigator url="./child?id={{id}}"/>')
  const scan = (entries: string) =>
    analyze({
      outDir,
      extends: [],
      rules: { 'mp/unused-page': ['warn', { entries }] },
    }).findings

  expect(scan('/sub/entry')).toMatchObject([
    {
      rule: 'mp/unused-page',
      file: 'app.json',
      feature: 'dead',
      line: 1,
      column: app.indexOf('"dead"') + 1,
    },
  ])
  expect(scan('sub/entry, dead')).toStrictEqual([])
})

it('limits unrestricted classes to isolated styles and preserves external classes', () => {
  const { file, outDir } = createProject()

  file('card.json', '{"component":true,"styleIsolation":"isolated"}')
  file(
    'card.js',
    "Component({externalClasses:['badge'],data:{name:'tone-'+id}})",
  )
  file('card.wxml', `<view class="{{ ok ? 'yes' : 'no' }}"/>`)
  file('index.wxml', '<card class="{{classes}}"/>')
  file('card.wxss', '.badge,.tone-dark,.yes,.no{}\n.only-page{}')
  const scan = () =>
    analyze({ outDir, extends: [], rules: { 'mp/unused-style': 'warn' } })
      .findings

  expect(scan()).toMatchObject([
    {
      rule: 'mp/unused-style',
      file: 'card.wxss',
      feature: '.only-page',
      line: 2,
      column: 1,
    },
  ])
  file('card.json', '{"component":true,"styleIsolation":"shared"}')
  expect(scan()).toStrictEqual([])
})

it('keeps paths with dynamic directories, nested template quotes and computed names', () => {
  const { file, outDir } = createProject()

  file('index.js', "load(base+'/logo.png');load('icon-'+id+'.png')")
  file(
    'index.wxml',
    `<image src="/flags/{{ ok ? 'en' : 'fr' }}.png"/><image src="{{root}}/hero.jpg"/>`,
  )

  for (const name of [
    'img/logo.png',
    'icon-1.png',
    'flags/en.png',
    'img/hero.jpg',
    'unused.png',
  ]) {
    file(name, 'x')
  }

  expect(
    analyze({ outDir, extends: [], rules: { 'mp/unused-asset': 'warn' } })
      .findings,
  ).toMatchObject([
    { rule: 'mp/unused-asset', file: 'unused.png', line: 1, column: 1 },
  ])
})

it('compares emitted code without map trailers and allows runtime and size exclusions', () => {
  const { file, outDir } = createProject()

  for (const dir of ['a', 'b']) {
    file(`${dir}/runtime.abcdef.js`, 'bootstrap()')
    file(`${dir}/empty.js`, 'Page({})')
    file(`${dir}/small.js`, 'go()')
    file(`${dir}/logic.js`, `renderCard()\n//# sourceMappingURL=${dir}.map`)
  }

  expect(
    analyze({
      outDir,
      extends: [],
      rules: {
        'mp/duplicate-script': ['warn', { minBytes: 5, ignoreRuntime: true }],
      },
    }).findings,
  ).toMatchObject([
    { rule: 'mp/duplicate-script', file: 'b/logic.js', line: 1, column: 1 },
  ])
})

it('groups cnpm, pnpm and Yarn installs by the actual scoped dependency', () => {
  const { file, outDir } = createProject()
  const first = 'a/node_modules/_@team+lib@1.0.0@@team/lib/package.json'

  file(first, '{"version":"1.0.0"}')
  file(
    'b/node_modules/.pnpm/@team+lib@2.0.0/node_modules/@team/lib/package.json',
    '{"version":"2.0.0"}',
  )
  file(
    'c/.yarn/unplugged/lib/node_modules/alias/package.json',
    '{"name":"@team/lib","version":" 2.0.0 "}',
  )
  expect(
    analyze({
      outDir,
      extends: [],
      rules: { 'mp/multiple-dependency-versions': 'warn' },
    }).findings,
  ).toMatchObject([
    {
      rule: 'mp/multiple-dependency-versions',
      file: first,
      line: 1,
      column: 1,
      feature: '@team/lib (1.0.0, 2.0.0)',
    },
  ])
})

it('resolves external class attributes declared after their consumers', () => {
  const { file, outDir } = createProject()

  file('a.wxml', '<card badge="highlight" title="missing"/>')
  file('app.wxss', '.highlight{}\n.missing{}')
  file('card.js', "Component({externalClasses:['badge']})")
  expect(
    analyze({ outDir, extends: [], rules: { 'mp/unused-style': 'warn' } })
      .findings,
  ).toMatchObject([
    {
      rule: 'mp/unused-style',
      file: 'app.wxss',
      feature: '.missing',
      line: 2,
      column: 1,
    },
  ])
})
