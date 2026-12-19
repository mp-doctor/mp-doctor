import { defineRule } from '@mp-doctor/rule-sdk'
import { createRuleTester } from '@mp-doctor/rule-sdk/testing'
import { createAnalyzer, rules } from '@mp-doctor/rules'
import type { RuleConfig, AnalyzerFactory } from '@mp-doctor/types'
import { expect, it } from 'vitest'
import { createProject, analyze, wechat } from '#testing'

const official = { ...rules, ...wechat.rules }

type Id = keyof typeof official
type Example = {
  filename: string
  code: string
  valid: string
  column: number
  files?: Record<string, string>
  options?: unknown
  validFilename?: string
  location?: string
}

function script(code: string, valid: string, column = 1): Example {
  return {
    filename: 'app.js',
    code,
    valid,
    column,
  }
}

function style(code: string, valid = 'a{x:1}', column = 3): Example {
  return {
    filename: 'a.css',
    code,
    valid,
    column,
  }
}

function template(code: string, column = 1): Example {
  return {
    filename: 'a.wxml',
    code,
    valid: '<view/>',
    column,
  }
}

const examples: Record<Id, Example> = {
  'js/global-this': script(
    'globalThis',
    'function f(globalThis){return globalThis}',
  ),
  'js/weak-map': script('WeakMap', 'function f(WeakMap){return WeakMap}'),
  'js/finalization-registry': script(
    'FinalizationRegistry',
    'function f(FinalizationRegistry){return FinalizationRegistry}',
  ),
  'js/fetch': script('fetch', 'function f(fetch){return fetch}'),
  'js/navigator': script(
    'navigator',
    'function f(navigator){return navigator}',
  ),
  'js/local-storage': script(
    'localStorage',
    'function f(localStorage){return localStorage}',
  ),
  'js/text-decoder': script(
    'TextDecoder',
    'function f(TextDecoder){return TextDecoder}',
  ),
  'js/abort-controller': script(
    'AbortController',
    'function f(AbortController){return AbortController}',
  ),
  'js/top-level-await': script(
    'await load()',
    'async function f(){await load()}',
  ),
  'js/dynamic-import': script('import(name)', 'loader.import(name)'),
  'js/private-methods': script('class X{#f(){}}', 'class X{f(){}}', 9),
  'js/optional-catch-binding': script('try{}catch{}', 'try{}catch(e){}', 6),
  'regexp/inline-modifiers': script('/(?i:a)/', '/(?:a)/i'),
  'css/custom-properties': style('a{--c:red}', 'a{x:"var(--c)"}'),
  'css/logical-properties': style(
    'a{margin-inline-start:1px}',
    'a{margin-left:1px}',
  ),
  'css/position-sticky': style('a{position:sticky}', 'a{position:fixed}'),
  'css/scroll-snap': style(
    'a{scroll-snap-type:x mandatory}',
    'a{overflow:scroll}',
  ),
  'css/subgrid': style(
    'a{grid-template-columns:subgrid}',
    'a{grid-template-columns:[subgrid] 1fr}',
  ),
  'css/anchor-positioning': style(
    'a{anchor-name:--box}',
    'a{overflow-anchor:none}',
  ),
  'css/view-transition': style(
    'a{view-transition-name:card}',
    'a{transition:none}',
  ),
  'js/optional-chaining': script('a?.b', 'a.b'),
  'js/nullish-coalescing': script('a ?? b', 'a || b'),
  'js/logical-assignment': script('a ||= b', 'a = b'),
  'js/private-fields': script('class X{#a}', 'class X{a}', 9),
  'js/static-block': script('class X{static {}}', 'class X{}', 9),
  'js/no-intl': script('Intl.x', 'function f(Intl){Intl.x}'),
  'js/no-bigint': script('12n', '12'),
  'js/weak-ref': script('WeakRef', 'obj.WeakRef'),
  'js/aggregate-error': script('AggregateError', 'obj.AggregateError'),
  'js/window': script('window.x', 'obj.window'),
  'js/document': script('document.x', 'obj.document'),
  'js/text-encoder': script('TextEncoder', 'obj.TextEncoder'),
  'js/url': script('URL', 'obj.URL'),
  'js/structured-clone': script('structuredClone(x)', 'obj.structuredClone(x)'),
  'js/dayjs-timezone': script(
    "require('dayjs/plugin/timezone')",
    "require('dayjs')",
  ),
  'js/array-at': script('[].at(0)', '"".at(0)', 4),
  'js/array-flat': script('[].flat()', '[].map(f)', 4),
  'js/array-flat-map': script('[].flatMap(f)', '[].map(f)', 4),
  'js/array-find-last': script('[].findLast(f)', '[].find(f)', 4),
  'js/array-to-sorted': script('[].toSorted()', '[].sort()', 4),
  'js/string-at': script('"".at(0)', '[].at(0)', 4),
  'js/string-match-all': script('"".matchAll(x)', '"".match(x)', 4),
  'js/string-replace-all': script('"".replaceAll(x)', '"".replace(x)', 4),
  'js/string-trim-start': script('"".trimStart()', '"".trim()', 4),
  'js/object-from-entries': script(
    'Object.fromEntries(x)',
    'Object.entries(x)',
    8,
  ),
  'js/object-has-own': script('Object.hasOwn(x,y)', 'Object.keys(x)', 8),
  'js/object-group-by': script('Object.groupBy(x,y)', 'Object.keys(x)', 8),
  'js/promise-all-settled': script(
    'Promise.allSettled(x)',
    'Promise.all(x)',
    9,
  ),
  'js/promise-any': script('Promise.any(x)', 'Promise.all(x)', 9),
  'js/promise-with-resolvers': script(
    'Promise.withResolvers()',
    'Promise.resolve()',
    9,
  ),
  'js/array-find-last-index': script(
    '[].findLastIndex(f)',
    '[].findIndex(f)',
    4,
  ),
  'js/array-to-reversed': script('[].toReversed()', '[].reverse()', 4),
  'js/array-to-spliced': script('[].toSpliced(0,1)', '[].splice(0,1)', 4),
  'js/array-with': script('[1].with(0,2)', '"x".with(0,2)', 5),
  'js/string-trim-end': script('"".trimEnd()', '"".trim()', 4),
  'js/string-is-well-formed': script(
    '"".isWellFormed()',
    '[].isWellFormed()',
    4,
  ),
  'js/string-to-well-formed': script(
    '"".toWellFormed()',
    '[].toWellFormed()',
    4,
  ),
  'js/object-get-own-property-descriptors': script(
    'Object.getOwnPropertyDescriptors(x)',
    'Object.getOwnPropertyDescriptor(x,k)',
    8,
  ),
  'js/map-group-by': script(
    'Map.groupBy(x,f)',
    'function f(Map){Map.groupBy(x,f)}',
    5,
  ),
  'js/set-union': script('new Set().union(x)', '[].union(x)', 11),
  'js/set-intersection': script(
    'new Set().intersection(x)',
    '"".intersection(x)',
    11,
  ),
  'js/set-difference': script(
    'new Set().difference(x)',
    '[].difference(x)',
    11,
  ),
  'js/promise-finally': script(
    'Promise.resolve().finally(f)',
    'Promise.resolve().then(f)',
    19,
  ),
  'js/promise-try': script(
    'Promise.try(f)',
    'function f(Promise){Promise.try(f)}',
    9,
  ),
  'js/regexp-escape': script(
    'RegExp.escape(x)',
    'function f(RegExp){RegExp.escape(x)}',
    8,
  ),
  'regexp/unicode-property-escapes': script('/\\p{Letter}/u', '/a/u'),
  'regexp/lookbehind': script('/(?<=a)b/', '/a(?=b)/'),
  'regexp/named-group': script('/(?<a>b)/', '/(b)/'),
  'regexp/dot-all': script('/./s', '/./'),
  'regexp/indices': script('/x/d', '/x/g'),
  'regexp/unicode-sets': script('/x/v', '/x/u'),
  'css/color-mix': style('a{x:color-mix(in srgb,red,blue)}', 'a{x:red}', 5),
  'css/oklch': style('a{x:oklch(1 0 0)}', 'a{x:red}', 5),
  'css/lab': style('a{x:lab(1 0 0)}', 'a{x:red}', 5),
  'css/relative-color': style('a{x:rgb(from red r g b)}', 'a{x:rgb(1 0 0)}', 5),
  'css/flex-gap': style('a{gap:1px;display:flex}', 'a{gap:1px;display:grid}'),
  'css/grid': style('a{display:grid}', 'a{display:block}'),
  'css/inset': style('a{inset:0}'),
  'css/aspect-ratio': style('a{aspect-ratio:1}'),
  'css/backdrop-filter': style('a{backdrop-filter:none}'),
  'css/filter': style('a{filter:none}'),
  'css/mask': style('a{mask:none}'),
  'css/dvh': style('a{x:1dvh}', 'a{x:1vh}', 5),
  'css/svh': style('a{x:1svh}', 'a{x:1vh}', 5),
  'css/lvh': style('a{x:1lvh}', 'a{x:1vh}', 5),
  'css/clamp': style('a{x:clamp(1,2,3)}', 'a{x:2}', 5),
  'css/has': style('a:has(b){}', 'a b{}', 2),
  'css/is': style('a:is(b){}', 'a b{}', 2),
  'css/where': style('a:where(b){}', 'a b{}', 2),
  'css/nesting': style('a{b{}}', 'a b{}'),
  'css/layer': style('@layer x{}', 'a{}', 1),
  'css/container': style('@container x{}', 'a{}', 1),
  'parse/error': script('const = 0', 'const a = 0', 7),
  'mp/unused-script': {
    ...script('App({})', "require('./lib')"),
    files: { 'lib.js': 'run()' },
    location: 'lib.js',
  },
  'mp/deep-dependency': {
    ...script("require('./lib')", 'App({})'),
    files: { 'lib.js': "require('./leaf')", 'leaf.js': '' },
    location: 'lib.js',
    options: { maxDepth: 1 },
  },
  'mp/large-dependency': {
    filename: 'node_modules/lib/a.js',
    code: 'run()',
    valid: 'go()',
    column: 1,
    options: { maxBytes: 4 },
  },
  'mp/main-package-dependency': {
    filename: 'sub/a.js',
    code: "require('../node_modules/lib/index')",
    valid: 'run()',
    column: 1,
    files: {
      'app.json': '{"subPackages":[{"root":"sub","pages":[]}]}',
      'node_modules/lib/index.js': 'run()',
    },
    location: 'node_modules/lib/index.js',
  },
  'mp/duplicate-style': {
    filename: 'b.wxss',
    code: '.a{}',
    valid: '.b{}',
    files: { 'a.wxss': '.a{}' },
    column: 1,
  },
  'mp/duplicate-template': {
    filename: 'b.wxml',
    code: '<view/>',
    valid: '<text/>',
    files: { 'a.wxml': '<view/>' },
    column: 1,
  },
  'mp/invalid-source-map': {
    filename: 'app.js.map',
    code: '{}',
    valid: '{"version":3,"sources":[],"mappings":""}',
    files: { 'app.js': 'App({})' },
    column: 1,
  },
  'mp/unused-page': {
    filename: 'home.wxml',
    code: '<view/>',
    valid: '<navigator url="/other"/>',
    files: {
      'app.json': '{"pages":["home","other"]}',
      'home.js': '',
      'other.js': '',
      'other.wxml': '',
    },
    location: 'app.json',
    column: 18,
  },
  'mp/unused-style': {
    filename: 'home.wxml',
    code: '<view/>',
    valid: '<view class="card"/>',
    files: { 'app.wxss': '.card{}' },
    location: 'app.wxss',
    column: 1,
  },
  'mp/duplicate-script': {
    filename: 'other.js',
    code: 'run()',
    valid: 'other()',
    files: { 'app.js': 'run()' },
    column: 1,
  },
  'mp/multiple-dependency-versions': {
    filename: 'sub/node_modules/lib/package.json',
    code: '{"version":"2.0.0"}',
    valid: '{"version":"1.0.0"}',
    files: { 'miniprogram_npm/lib/package.json': '{"version":"1.0.0"}' },
    location: 'miniprogram_npm/lib/package.json',
    column: 1,
  },
  'mp/unused-asset': {
    filename: 'home.wxml',
    code: '<view/>',
    valid: '<image src="a.png"/>',
    files: { 'a.png': 'image' },
    location: 'a.png',
    column: 1,
  },
  'wechat/unused-component': {
    filename: 'home.wxml',
    code: '<view/>',
    valid: '<card/>',
    files: { 'home.json': '{"usingComponents":{"card":"./card"}}' },
    location: 'home.json',
    column: 21,
  },
  'mp/circular-dependency': {
    ...script("require('./lib')", 'App({})'),
    files: { 'lib.js': "require('./app')" },
  },
  'mp/duplicate-dependency': {
    filename: 'sub/miniprogram_npm/lib/index.js',
    code: 'f()',
    valid: 'g()',
    files: {
      'app.json': '{"subPackages":[{"root":"sub","pages":[]}]}',
      'miniprogram_npm/lib/index.js': 'f()',
    },
    location: 'miniprogram_npm/lib/index.js',
    column: 1,
  },
  'mp/duplicate-asset': {
    filename: 'b.png',
    files: { 'a.png': 'abcd' },
    code: 'abcd',
    valid: 'abce',
    column: 1,
  },
  'mp/large-script': {
    ...script('a()', 'a'),
    options: { maxBytes: 1 },
  },
  'mp/large-style': {
    ...style('a{x:1}', 'a{}', 1),
    filename: 'a.wxss',
    options: { maxBytes: 3 },
  },
  'mp/large-inline-asset': {
    ...style(
      'a{x:url(data:image/png;base64,AAAAAQ==)}',
      'a{x:url(data:image/png;base64,AAAA)}',
      9,
    ),
    options: { maxBytes: 4 },
  },
  'mp/source-map-in-package': {
    filename: 'a.js.map',
    validFilename: 'a.map.txt',
    code: '{}',
    valid: '{}',
    column: 1,
  },
  'mp/asset-size': {
    filename: 'a.png',
    code: 'abcd',
    valid: 'abc',
    column: 1,
    options: { maxBytes: 3 },
  },
  'wechat/deprecated-api': script('wx.chooseImage()', 'wx.chooseMedia()', 4),
  'wechat/api-version': {
    ...script(
      'wx.getWindowInfo()',
      'if(wx.getWindowInfo) wx.getWindowInfo()',
      4,
    ),
    options: { ignoreGuarded: true },
  },
  'wechat/component-version': template('<page-container/>'),
  'wechat/attribute-version': template('<button open-type="chooseAvatar"/>', 9),
  'wechat/event-version': template('<button bindchooseavatar="x"/>', 9),
  'wechat/wxs-syntax': {
    ...script('let x = 1', 'var x = 1'),
    filename: 'a.wxs',
  },
  'wechat/skyline-style': {
    ...style('a{display:grid}', 'a{display:flex}'),
    filename: 'a.wxss',
    files: { 'a.json': '{"renderer":"skyline"}' },
  },
  'wechat/unsupported-selector': {
    ...style('.card[data-id]{}', '.card{}', 6),
    filename: 'a.wxss',
    files: { 'a.json': '{"renderer":"skyline"}' },
  },
  'wechat/image-mode': {
    ...template('<image/>'),
    valid: '<image mode="aspectFit"/>',
  },
  'wechat/renderer': {
    ...template('<list-view/>'),
    files: { 'a.json': '{"renderer":"webview"}' },
  },
  'wechat/project-version': {
    filename: 'project.config.json',
    code: '{"libVersion":"2.0"}',
    valid: '{"libVersion":"3.0"}',
    column: 2,
  },
  'wechat/minification': {
    filename: 'project.config.json',
    code: '{"setting":{"minified":false}}',
    valid: '{"setting":{"minified":true}}',
    column: 13,
  },
  'wechat/component-selector': {
    ...style('view{}', '.card{}', 1),
    filename: 'a.wxss',
    files: { 'a.json': '{"component":true}' },
  },
  'wechat/no-local-webp': {
    filename: 'a.webp',
    validFilename: 'a.png',
    code: 'x',
    valid: 'x',
    column: 1,
  },
  'wechat/unregistered-page': {
    filename: 'app.js',
    code: 'wx.navigateTo({url:"/missing"})',
    valid: 'wx.navigateTo({url:"/page"})',
    column: 20,
    files: {
      'app.json':
        '{"pages":["home","page"],"tabBar":{"list":[{"pagePath":"home"}]}}',
    },
  },
  'wechat/invalid-tabbar-route': {
    filename: 'app.js',
    code: 'wx.navigateTo({url:"/home"})',
    valid: 'wx.switchTab({url:"/home"})',
    column: 20,
    files: {
      'app.json':
        '{"pages":["home","page"],"tabBar":{"list":[{"pagePath":"home"}]}}',
    },
  },
  'wechat/invalid-entry-page': {
    filename: 'app.json',
    code: '{"pages":["home"],"entryPagePath":"missing"}',
    valid: '{"pages":["home"],"entryPagePath":"home"}',
    column: 35,
  },
  'wechat/invalid-tabbar': {
    filename: 'app.json',
    code: '{"pages":["home"],"tabBar":{"list":[{"pagePath":"missing"}]}}',
    valid: '{"pages":["home"],"tabBar":{"list":[{"pagePath":"home"}]}}',
    column: 49,
  },
  'wechat/duplicate-page': {
    filename: 'app.json',
    code: '{"pages":["home","home"]}',
    valid: '{"pages":["home","other"]}',
    column: 18,
  },
  'wechat/invalid-preload-rule': {
    filename: 'app.json',
    code: '{"pages":["home"],"preloadRule":{"home":{"packages":["missing"]}}}',
    valid: '{"pages":["home"],"preloadRule":{"home":{"packages":["__APP__"]}}}',
    column: 54,
  },
  'wechat/invalid-component': {
    filename: 'home.json',
    code: '{"usingComponents":{"card":"/card"}}',
    valid: '{"usingComponents":{"card":"plugin://test/card"}}',
    files: { 'card.js': '', 'card.json': '{}', 'card.wxml': '' },
    column: 28,
  },
  'wechat/missing-reference': {
    ...script("require('./missing')", "require('./util')"),
    files: { 'util.js': '' },
  },
  'wechat/cross-package': {
    ...script("require('./pkg/a')", "require('./util')"),
    files: {
      'pkg/a.js': '',
      'util.js': '',
      'app.json': '{"subPackages":[{"root":"pkg","pages":[]}]}',
    },
  },
  'wechat/package-size': {
    filename: 'a.png',
    code: 'abcd',
    valid: 'abc',
    column: 1,
    options: { maxBytes: 3 },
    location: '.',
  },
  'wechat/main-package-size': {
    filename: 'a.png',
    code: 'abcd',
    valid: 'abc',
    column: 1,
    options: { maxBytes: 3 },
    location: '.',
  },
  'wechat/total-package-size': {
    filename: 'a.png',
    code: 'abcd',
    valid: 'abc',
    column: 1,
    options: { maxBytes: 3 },
    location: '.',
  },
}

function exampleFor(id: Id) {
  const {
    filename,
    code,
    valid,
    column,
    options,
    location,
    files = {},
  } = examples[id]
  const match = { file: location ?? filename, line: 1, column }
  const input = { files, filename, options }
  const setting: RuleConfig = options === undefined ? 'warn' : ['warn', options]

  return {
    id,
    match,
    setting,
    valid: {
      ...input,
      filename: examples[id].validFilename ?? filename,
      code: valid,
    },
    invalid: { ...input, code, errors: [match] },
  }
}

const cases = Object.keys(official)
  .filter((id): id is Id => Object.hasOwn(examples, id))
  .map(exampleFor)

it.each(cases)(
  'reports the same matches for $id in rule tests and standalone scans',
  ({ id, match, setting, valid, invalid }) => {
    const targets = { wechatBaseLibrary: '2.9' }
    const tester = createRuleTester(wechat, targets)

    tester.run(id, official[id], { valid: [valid], invalid: [invalid] })

    function project(input: typeof valid) {
      const { file, outDir } = createProject()

      for (const [path, content] of Object.entries(input.files)) {
        file(path, content)
      }

      file(input.filename, input.code)

      return {
        outDir,
        targets,
        extends: [],
      }
    }

    const options = project(invalid)
    const config = { rules: { [id]: setting } }
    const alias = analyze({
      ...options,
      plugins: { team: { rules: { sample: official[id] } } },
      rules: { 'team/sample': setting },
    })

    expect(alias.findings).toMatchObject([{ rule: 'team/sample', ...match }])
    expect(analyze({ ...options, ...config }).findings).toMatchObject([
      { rule: id, ...match },
    ])
    expect(analyze({ ...project(valid), ...config }).findings).toStrictEqual([])
  },
)

it('runs shared rules without a platform and keeps match IDs independent of display text', () => {
  const intl = rules['js/no-intl']

  expect(() =>
    createRuleTester().run(
      'no-intl',
      {
        ...intl,
        meta: { ...intl.meta, description: 'Internationalization API' },
      },
      {
        valid: [{ filename: 'app.js', code: 'function f(Intl){Intl.x}' }],
        invalid: [
          {
            filename: 'app.js',
            code: '\n  Intl.x',
            errors: [
              {
                line: 2,
                column: 3,
                phase: 'module',
                feature: 'Internationalization API',
              },
            ],
          },
        ],
      },
    ),
  ).not.toThrow()
})

it('shares analysis across official and third-party rules and reuses syntax trees in events and file hooks', () => {
  const { outDir, file } = createProject()
  const seen: unknown[] = []
  const meta = rules['js/no-intl'].meta
  const plugin = defineRule({
    meta,
    create({ report }) {
      return {
        analyzer: createAnalyzer,
        matches: {
          'js/no-intl'(match, input) {
            seen.push(input?.ast)
            report(match)
          },
          'css/grid'(match, input) {
            seen.push(input?.ast)
            report(match)
          },
        },
        file(input) {
          seen.push(input.ast)
        },
      }
    },
  })
  const options = {
    outDir,
    plugins: { team: { rules: { plugin } } },
    rules: { 'team/plugin': 'warn' } as const,
  }

  file('a.js', 'Intl.x')
  file('b.css', 'a{display:grid}')
  expect(analyze(options).findings).toMatchObject([
    { rule: 'js/no-intl', file: 'a.js', line: 1, column: 1 },
    { rule: 'team/plugin', file: 'a.js', line: 1, column: 1, phase: 'module' },
    { rule: 'css/grid', file: 'b.css', line: 1, column: 3 },
    { rule: 'team/plugin', file: 'b.css', line: 1, column: 3 },
  ])
  expect(seen).toHaveLength(4)
  expect(seen[0]).toBeDefined()
  expect(seen[0]).toBe(seen[1])
  expect(seen[2]).toBeDefined()
  expect(seen[2]).toBe(seen[3])
  expect(
    analyze({ ...options, extends: [] }).findings.map(item => item.rule),
  ).toStrictEqual(['team/plugin', 'team/plugin'])
})

it('deduplicates factories, skips disabled rules, and creates analyzers per scan', () => {
  const { outDir, file } = createProject()
  const events: string[] = []
  const analyzer: AnalyzerFactory = () => {
    events.push('setup')

    return (input, emit) => {
      events.push(input.filename)
      emit('team/marker', 0)
    }
  }
  const sample = defineRule({
    meta: rules['js/no-intl'].meta,
    create({ report }) {
      return {
        analyzer,
        matches: { 'team/marker': report },
      }
    },
  })
  const options = {
    outDir,
    plugins: { team: { rules: { one: sample, two: sample } } },
    extends: [],
  }

  file('a.js', 'App({})')
  file('b.css', 'a{}')
  analyze(options)
  expect(events).toHaveLength(0)

  for (let i = 0; i < 2; i++) {
    const result = analyze({
      ...options,
      rules: { 'team/one': 'warn', 'team/two': 'warn' },
    })

    expect(result.findings.map(item => item.rule)).toStrictEqual([
      'team/one',
      'team/two',
      'team/one',
      'team/two',
    ])
    expect(events.splice(0)).toStrictEqual(['setup', 'a.js', 'b.css'])
  }
})

it('reads dependency exports from memory and isolates modules with the same name across rule tests', () => {
  const entry = {
    filename: 'app.js',
    code: "const lib = require('./lib'); lib.at(0)",
  }

  expect(() =>
    createRuleTester(wechat).run('js/array-at', rules['js/array-at'], {
      valid: [{ ...entry, files: { 'lib.js': 'exports.at = () => 0' } }],
      invalid: [
        {
          ...entry,
          files: { 'lib.js': 'exports.map = () => 0' },
          errors: [{ file: 'app.js', column: 35, phase: 'module' }],
        },
      ],
    }),
  ).not.toThrow()
})

it('counts additional files by subpackage and lets rule options override the project limit', () => {
  const entry = {
    filename: 'sub/a.png',
    code: '✓'.repeat(20),
    files: {
      'app.json': '{"subPackages":[{"root":"sub","pages":[]}]}',
      'sub/b.png': 'x',
    },
    maxPackageBytes: 60,
  }

  expect(() =>
    createRuleTester(wechat).run(
      'package-size',
      wechat.rules['wechat/package-size'],
      {
        valid: [{ ...entry, options: { maxBytes: 61 } }],
        invalid: [
          {
            ...entry,
            errors: [
              { file: 'sub', line: 1, column: 1, feature: '61 B > 60 B' },
            ],
          },
        ],
      },
    ),
  ).not.toThrow()
})

it('locates escaped project config keys in the original JSON', () => {
  const { file, outDir } = createProject()

  file(
    'project.config.json',
    String.raw`{"lib\u0056ersion":"2.0","setting":{"min\u0069fied":false}}`,
  )
  const result = analyze({ outDir, targets: { wechatBaseLibrary: '2.9' } })

  expect(result.findings).toMatchObject([
    {
      rule: 'wechat/project-version',
      file: 'project.config.json',
      line: 1,
      column: 2,
    },
    {
      rule: 'wechat/minification',
      file: 'project.config.json',
      line: 1,
      column: 37,
    },
  ])
})
