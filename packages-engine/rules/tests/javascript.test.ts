import { expect, it } from 'vitest'
import { createProject, analyze, defineConfig } from '#testing'

it('detects features and static regexes in minified scripts while skipping strings, comments, and local bindings', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    String.raw`// Object.hasOwn(a)
"obj.at(-1)";
function local(Object,Intl,RegExp){Object.fromEntries(a);Intl.x;new RegExp("(?<=a)")}
const a = [1,2].at(-1); items.at(-1); Object['hasOwn']({}, "k"); Object.fromEntries(entries);
items.flatMap(fn); 'abc'.replaceAll('a','b');Promise.any([]); a?.x ?? 2; b ||= 1;
class Example { #x; static {} }
const pattern=/(?<=a)(?<foo>\p{Emoji})/us
new RegExp("\\p{Letter}","u")
RegExp("abc","d")
RegExp(dynamic)
`,
  )
  const report = analyze({ outDir, targets: { ios: '15.0', chrome: '100' } })
  const ids = report.findings.map(item => item.rule)

  expect(ids).toHaveLength(18)
  expect(
    ids.filter(id => id === 'regexp/unicode-property-escapes'),
  ).toHaveLength(2)
  expect(ids).toStrictEqual(
    expect.arrayContaining([
      'regexp/named-group',
      'regexp/lookbehind',
      'regexp/dot-all',
      'regexp/indices',
      'js/logical-assignment',
      'js/optional-chaining',
      'js/nullish-coalescing',
      'js/static-block',
      'js/private-fields',
      'js/array-flat-map',
      'js/string-replace-all',
      'js/promise-any',
    ]),
  )
  expect(
    report.findings.filter(item => item.rule === 'js/array-at'),
  ).toMatchObject([
    {
      confidence: 'high',
      line: 4,
      column: 17,
      status: 'unsupported',
      support: {
        ios: { version: '15.4', status: 'unsupported' },
        chrome: { status: 'supported' },
      },
    },
    { confidence: 'medium' },
  ])
  expect(
    report.findings.find(item => item.rule === 'js/object-from-entries'),
  ).toMatchObject({ severity: 'info', status: 'supported' })
})

it('distinguishes WeChat base library support, guards, and explicit rule overrides', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    `if(wx.canIUse('getWindowInfo')) wx.getWindowInfo();
 wx.getWindowInfo();wx.getPrivacySetting?.({});typeof Intl!=="undefined" && Intl.DateTimeFormat();BigInt(2);13n`,
  )
  const options = defineConfig({
    outDir,
    targets: { wechatBaseLibrary: '2.9.0' },
    rules: { 'js/no-bigint': 'error', 'js/no-intl': 'off' },
  })
  const { findings, failed } = analyze(options)

  expect(failed).toBe(true)
  expect(findings).toMatchObject([
    { feature: 'wx.canIUse', status: 'supported' },
    { feature: 'wx.getWindowInfo', guarded: true, severity: 'info' },
    {
      status: 'unsupported',
      severity: 'warn',
      support: { wechatBaseLibrary: { version: '2.20.1' } },
    },
    { rule: 'js/optional-chaining' },
    { feature: 'wx.getPrivacySetting', guarded: true },
    { rule: 'js/no-bigint', severity: 'error' },
    { rule: 'js/no-bigint', severity: 'error' },
  ])
  expect(
    analyze({ ...options, targets: { wechatBaseLibrary: '2.20.1' } })
      .findings[1]?.status,
  ).toBe('supported')
})

it('recognizes static capability checks and skips dynamic calls and shadowed objects', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    `
    function local(wx, BigInt) { wx.getWindowInfo(); BigInt(1) }
    if (typeof Intl !== 'undefined') Intl.NumberFormat()
    Object.hasOwn && Object.hasOwn({}, 'x')
    api[method]()
    require('dayjs/plugin/timezone')
  `,
  )
  const report = analyze({ outDir })

  expect(report.findings).toMatchObject([
    { rule: 'js/no-intl', guarded: true },
    { rule: 'js/no-intl', guarded: true },
    { rule: 'js/object-has-own', guarded: true },
    { rule: 'js/dayjs-timezone', guarded: false },
  ])
})

it('tracks guards through negation, early exits, and short circuits within the active branch and function', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    `function run(){
    if (!wx.canIUse('getWindowInfo')) return
    wx.getWindowInfo()
    if(!Object.hasOwn) fallback();else Object.hasOwn({},'id')
    'undefined'===typeof Object.fromEntries ? null : Object.fromEntries(entries)
    !items.at || items.at(0)
    if (Object.hasOwn || other) Object.hasOwn({},'id')
    if (Object.hasOwn) runLater(()=>Object.hasOwn({},'id'))
    if (!items.at) items.at(0)
    if (typeof Array.prototype.at === 'function') [1].at(0)
  }`,
  )
  const { findings } = analyze({
    outDir,
    rules: { 'wechat/api-version': 'warn' },
  })

  expect(findings.slice(1).map(i => i.guarded)).toStrictEqual([
    true,
    true,
    true,
    true,
    false,
    false,
    false,
    true,
  ])
})

it('identifies modules, IIFEs, app launch, page load, and nested callbacks', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    `(() => Object.fromEntries([]))()
    ;App({onLaunch(){ wx.getWindowInfo();setTimeout(()=>Promise.any([]));Intl.x }})
    Page({'onLoad':function(){[1].at(0)},onTap(){BigInt(1)}})
    function local(App){App({onLaunch(){ document.title }})}
    /(?<=a)/`,
  )
  const { findings } = analyze({ outDir })

  expect(findings.map(i => i.phase)).toStrictEqual([
    'module',
    'app-launch',
    'function',
    'app-launch',
    'page-load',
    'function',
    'function',
    'module',
  ])
})

it('ignores matching namespace and CommonJS exports while retaining prototype calls', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    `import * as ns from './mod.js'
  const e=require("./mod"),items=require("./array")
  e.at();e.flat();ns.at();items.at(0);[1].at(0)
  function local(require){const m=require("./mod");m.at(1)}
  let other=require("./mod");other=[];other.at(0)`,
  )
  file(
    'mod.js',
    `exports.flat=f,Object.defineProperty(exports,"at",{get(){return f}})`,
  )
  file('array.js', 'module.exports = [1]')
  const { findings } = analyze({ outDir })

  expect(findings.map(i => i.rule)).toStrictEqual(
    Array.from({ length: 4 }, () => 'js/array-at'),
  )
  expect(findings.map(i => i.line)).toStrictEqual([3, 3, 4, 5])
})

it('deduplicates Unicode property escapes per WXS regex and skips dynamic flags', () => {
  const { outDir, file } = createProject()

  file(
    'format.wxs',
    String.raw`const pattern = /[\p{Letter}\p{Number}]/v
new RegExp("(?<=abc)", flags)
new RegExp("[", "u")
items.at(0)`,
  )
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'regexp/unicode-sets', line: 1 },
    { rule: 'regexp/unicode-property-escapes', line: 1 },
    { rule: 'parse/error', line: 3, severity: 'error' },
    { rule: 'js/array-at', line: 4 },
    { rule: 'wechat/wxs-syntax', line: 1, column: 1 },
    { rule: 'wechat/wxs-syntax', line: 1, column: 17 },
    { rule: 'wechat/wxs-syntax', line: 2, column: 1 },
    { rule: 'wechat/wxs-syntax', line: 3, column: 1 },
  ])
})

it('distinguishes local parameters, object properties, and global host API references', () => {
  const { outDir, file } = createProject()

  file(
    'app.mjs',
    `
function local(window, document, URL) { window.x; document.title; new URL(path) }
const props = { document: obj.window, URL: obj.URL }
if (typeof window !== "undefined") window.x
document.title; new URL(path); new TextEncoder(); structuredClone(obj)`,
  )
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'js/window', guarded: true },
    { rule: 'js/window', guarded: true },
    { rule: 'js/document', guarded: false },
    { rule: 'js/url', guarded: false },
    { rule: 'js/text-encoder', guarded: false },
    { rule: 'js/structured-clone', guarded: false },
  ])
})

it('keeps nested matches, lifecycle guards and module ordering when skipping unrelated branches', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    `Math || require('./missing')
Page({onLoad(){
  if (!items.at) return
  consume(items['at'](0))
  require('core-js/modules/es.array.at')
  [1].at(0)
}})
require('core-js/modules/es.array.at')
;[2].at(0)`,
  )
  expect(analyze({ outDir }).findings).toMatchObject([
    {
      rule: 'js/array-at',
      line: 4,
      column: 17,
      phase: 'page-load',
      guarded: true,
      polyfill: { loaded: false },
    },
    {
      rule: 'js/array-at',
      line: 6,
      column: 7,
      phase: 'page-load',
      guarded: false,
      polyfill: { loaded: false },
    },
    {
      rule: 'js/array-at',
      line: 9,
      column: 6,
      phase: 'module',
      guarded: true,
      polyfill: { loaded: true },
    },
  ])
})

it('resolves hoisted globals, destructured parameters and shadowed lifecycle registrations', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    `function f(){wx.getWindowInfo(); if (flag) {var wx}}
function g({Promise}, [Intl]){Promise.any([]);Intl.x}
function h(Math, Page){Math || Page({onLoad(){Object.hasOwn(x,'y')}})}
try { run() } catch (RegExp) { new RegExp('[') }
wx.getWindowInfo()`,
  )
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'js/object-has-own', line: 3, column: 54, phase: 'function' },
    { rule: 'wechat/api-version', line: 5, column: 4, phase: 'module' },
  ])
})

it('checks optional module calls against later bindings and assignments', () => {
  const { outDir, file } = createProject()

  file('lib.js', 'exports.at = f')
  file(
    'app.js',
    `api?.['at']()
var api = require('./lib')
let other = require('./lib')
other.at?.()
other = []`,
  )
  expect(
    analyze({ outDir, extends: [], rules: { 'js/array-at': 'warn' } }).findings,
  ).toMatchObject([{ rule: 'js/array-at', line: 4, column: 7 }])
})

it('distinguishes Set and Promise receivers from literals, shadowed constructors and module exports', () => {
  const { outDir, file } = createProject()

  file('lib.js', 'exports.union = f;exports.finally = f')
  file(
    'app.js',
    [
      'const lib = require("./lib");lib.union(x);lib.finally(f)',
      'function local(Set,Promise){new Set().union(x);new Promise(f).finally(g)}',
      'new Set().finally(f);new Promise(f).difference(x);[].union(x)',
      'new Set().union(x)',
      'items.intersection(x)',
      'new Promise(f).finally(g)',
      'if(Map.groupBy) Map.groupBy(items, f)',
    ].join('\n'),
  )
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'js/set-union', line: 4, column: 11, confidence: 'high' },
    { rule: 'js/set-intersection', line: 5, column: 7, confidence: 'medium' },
    { rule: 'js/promise-finally', line: 6, column: 16, confidence: 'high' },
    { rule: 'js/map-group-by', line: 7, column: 21, guarded: true },
  ])
})

it('tracks versioned Set polyfills in load order and distinguishes native method support', () => {
  const { outDir, file } = createProject()

  file(
    'app.js',
    [
      'new Set().difference(x)',
      'require("core-js/modules/es.set.difference.v2.js")',
      'new Set().difference(x)',
      'RegExp.escape(x)',
      'Object.getOwnPropertyDescriptors(x)',
    ].join('\n'),
  )
  const { findings } = analyze({ outDir, targets: { chrome: '90' } })

  expect(findings).toMatchObject([
    {
      rule: 'js/set-difference',
      line: 1,
      column: 11,
      status: 'unsupported',
      severity: 'warn',
      polyfill: {
        module: 'es.set.difference.v2',
        loaded: false,
        requiredBy: ['chrome'],
      },
    },
    {
      rule: 'js/set-difference',
      line: 3,
      column: 11,
      severity: 'info',
      polyfill: { loaded: true },
    },
    {
      rule: 'js/regexp-escape',
      line: 4,
      column: 8,
      status: 'unsupported',
      polyfill: { module: 'es.regexp.escape', loaded: false },
    },
    {
      rule: 'js/object-get-own-property-descriptors',
      line: 5,
      column: 8,
      status: 'supported',
      severity: 'info',
    },
  ])
})

it('keeps top-level asynchronous iteration distinct from awaits inside async functions', () => {
  const { outDir, file } = createProject()

  file(
    'app.mjs',
    [
      'for await (const item of items) {}',
      'async function f(){ for await (const item of items) { await save(item) } }',
      'new RegExp("(?i:a)(?-i:b)")',
      'try {} catch {}',
    ].join('\n'),
  )

  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'js/top-level-await', line: 1, column: 1 },
    { rule: 'regexp/inline-modifiers', line: 3, column: 1 },
    { rule: 'js/optional-catch-binding', line: 4, column: 8 },
  ])
})

it('reports each optional chain once across members, calls and nested expressions', () => {
  const { outDir, file } = createProject()

  file('vendor.js', 'e?.scope?.on();n?.();e.scope.on()\na?.[b?.key]?.()')
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'js/optional-chaining', line: 1, column: 1 },
    { rule: 'js/optional-chaining', line: 1, column: 16 },
    { rule: 'js/optional-chaining', line: 2, column: 1 },
    { rule: 'js/optional-chaining', line: 2, column: 5 },
  ])
})

it.each([
  ['typeof wx.getWindowInfo<"u"', true, false],
  ['"u"<typeof wx.getWindowInfo', false, true],
  ['typeof wx.getWindowInfo<"z"', false, false],
  ['"u">typeof wx.getWindowInfo', true, false],
  ['`function`===typeof wx.getWindowInfo', true, false],
  ['null!=wx.getWindowInfo', true, false],
  ['wx.getWindowInfo!==undefined', true, false],
  ['undefined==wx.getWindowInfo', false, true],
  ['wx.getWindowInfo!==null', false, false],
  ['wx.getWindowInfo==null', false, true],
  ['wx.canIUse("getWindowInfo")===true', true, false],
  ['true!==wx.canIUse("getWindowInfo")', false, true],
  ['wx.canIUse("getWindowInfo")!=null', false, false],
  ['wx.canIUse("other")===true', false, false],
] as const)(
  'checks both branches of %s',
  (condition, consequent, alternate) => {
    const { outDir, file } = createProject()

    file(
      'app.js',
      `if(${condition}){\nwx.getWindowInfo()\n}else{\nwx.getWindowInfo()\n}`,
    )
    const { findings } = analyze({
      outDir,
      targets: { wechatBaseLibrary: '2.0.0' },
    })

    expect(
      findings.filter(f => f.feature === 'wx.getWindowInfo'),
    ).toMatchObject([
      { rule: 'wechat/api-version', line: 2, column: 4, guarded: consequent },
      { rule: 'wechat/api-version', line: 4, column: 4, guarded: alternate },
    ])
  },
)
