import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'

function scan(code: string) {
  const { file, outDir } = createProject()

  file('app.js', code)

  return analyze({
    outDir,
    extends: [],
    rules: { 'wechat/api-version': 'warn' },
    targets: { wechatBaseLibrary: '1.0' },
  }).findings
}

it.each([
  'const {getWindowInfo: read}=wx;read()',
  'let read; ({getWindowInfo:read}=wx);read()',
  'const a=wx,b=a;b["get"+"WindowInfo"]()',
  'const a=()=>({host:wx});a().host.getWindowInfo()',
  'function pick(v){ return v.getWindowInfo } pick(wx)()',
  'const read=flag?wx.getWindowInfo:wx.getWindowInfo;read()',
  'async function run(){const api=await Promise.resolve(wx);api.getWindowInfo()}',
  'Promise.resolve(wx).then(({getWindowInfo:read})=>read())',
  'Promise.race([Promise.resolve(wx),wx]).then(api=>api.getWindowInfo())',
  'Promise.any([Promise.reject(),wx]).then(api=>api.getWindowInfo())',
  'const a=Object.assign({},{open:wx.getWindowInfo});a.open()',
  'import copy from "@babel/runtime/helpers/extends";copy({},{open:wx.getWindowInfo}).open()',
  'import { _ as copy } from "@swc/helpers/_/_object_spread";copy({},{open:wx.getWindowInfo}).open()',
  'var o=require("@swc/helpers/_/_object_spread");(0,o._)({},{open:wx.getWindowInfo}).open()',
  'var s=(e,o)=>{for(var n in o||(o={}))f.call(o,n)&&t(e,n,o[n]);return e};s({},{open:wx.getWindowInfo}).open()',
  'var __spreadValues=(a,b)=>{for(var k in b||(b={}))if(has.call(b,k))put(a,k,b[k]);return a};__spreadValues({},{open:wx.getWindowInfo}).open()',
  'var s=(a,b)=>{for(var k in b||(b={}))if(has.call(b,k))put(a,k,b[k]);if(symbols)for(var k of symbols(b)){if(enumerable.call(b,k))put(a,k,b[k])}return a};s({},{open:wx.getWindowInfo}).open()',
])('resolves a stable host method in %s', code => {
  expect(scan(code)).toMatchObject([
    {
      rule: 'wechat/api-version',
      feature: 'wx.getWindowInfo',
      line: 1,
      guarded: false,
      status: 'unsupported',
    },
  ])
})

it.each([
  'function f(wx){const {getWindowInfo:read}=wx;read()}',
  'let read=wx.getWindowInfo;read=other;read()',
  'let read;if(flag)({getWindowInfo:read}=wx);read()',
  'let read;read();({getWindowInfo:read}=wx)',
  'const api=wx;api.getWindowInfo=other;api.getWindowInfo()',
  'const api=flag?wx:other;api.getWindowInfo()',
  'function pick(v){return v.getWindowInfo}pick(other)()',
  'Promise.race([wx,other]).then(api=>api.getWindowInfo())',
  'function f(Promise){Promise.resolve(wx).then(api=>api.getWindowInfo())}',
  'wx.then(api=>api.getWindowInfo())',
  'const copy=(a,b)=>a;copy({},{open:wx.getWindowInfo}).open()',
  'Object.assign({},{open:wx.getWindowInfo},{open:other}).open()',
  'var s=(e,o)=>{for(var n in o||(o={}))f.call(o,n)&&t(e,n,other[n]);return e};s({},{open:wx.getWindowInfo}).open()',
  'var s=(e,o)=>{for(var n in o||(o={}))t(e,k,o[k]);return e};s({},{open:wx.getWindowInfo}).open()',
  'var s=(e,o)=>{for(var n in o||(o={}))t(e,n,o[n]);e.open=other;return e};s({},{open:wx.getWindowInfo}).open()',
  'var s=(e,o)=>{for(var n in o||(o={}))t(e,n,o[n]);if(flag)e.open=other;return e};s({},{open:wx.getWindowInfo}).open()',
  'var o=require("other");(0,o._)({},{open:wx.getWindowInfo}).open()',
  'const __spreadValues=(a,b)=>a;__spreadValues({},{open:wx.getWindowInfo}).open()',
  'function f(Object){Object.assign({},{open:wx.getWindowInfo}).open()}',
])('skips uncertain or replaced host methods in %s', code => {
  expect(scan(code)).toStrictEqual([])
})

it('reports the actual invocation token and follows a detached factory', () => {
  expect(
    scan(
      '(0,wx.getWindowInfo)()\nconst {request:r}=wx;const t=r({});t.onChunkReceived(fn)',
    ),
  ).toMatchObject([
    {
      rule: 'wechat/api-version',
      feature: 'wx.getWindowInfo',
      line: 1,
      column: 7,
    },
    {
      rule: 'wechat/api-version',
      feature: 'wx.request().onChunkReceived',
      line: 2,
      column: 38,
    },
  ])
})

it.each([
  [
    'if(!wx.getWindowInfo){if(a)return;else throw err}const n=1;wx.getWindowInfo()',
    true,
  ],
  ['if(!wx.getWindowInfo){if(a)return}wx.getWindowInfo()', false],
  ['if(!wx.getWindowInfo)return;reset();wx.getWindowInfo()', false],
  ['if(wx.getWindowInfo){}else return;wx.getWindowInfo()', true],
  ['if(wx.getWindowInfo){reset()}else return;wx.getWindowInfo()', false],
  ['if(undefined === wx.getWindowInfo)return;wx.getWindowInfo()', true],
  ['const f=wx.getWindowInfo;f!==undefined&&f()', true],
  [
    'const undefined=other;wx.getWindowInfo!==undefined&&wx.getWindowInfo()',
    false,
  ],
  ['void 0!==wx.getWindowInfo&&wx.getWindowInfo()', true],
  ['void 0===wx.getWindowInfo&&wx.getWindowInfo()', false],
  ['(ready?wx.getWindowInfo:false)&&wx.getWindowInfo()', true],
  ['(ready?wx.getWindowInfo:true)&&wx.getWindowInfo()', false],
  ['(side(),wx.getWindowInfo)&&wx.getWindowInfo()', true],
  ['const {getWindowInfo:f}=wx;f&&f()', true],
  ['const f=wx.getWindowInfo;if(!f)return;f()', true],
  [
    'for(const x of list){if(!wx.getWindowInfo)continue;wx.getWindowInfo()}',
    true,
  ],
  ['wx.canIUse("getWindowInfo")===false||wx.getWindowInfo()', true],
] as const)('checks the active guard in %s', (code, guarded) => {
  expect(
    scan(`function run(){${code}}`).filter(
      item => item.feature === 'wx.getWindowInfo',
    ),
  ).toMatchObject([{ rule: 'wechat/api-version', line: 1, guarded }])
})

it.each([
  ['mp-weixin', 'wx', 'wechat', 'getWindowInfo'],
  ['mp-toutiao', 'tt', 'douyin', 'chooseMedia'],
  ['mp-alipay', 'my', 'alipay', 'addPhoneContact'],
  ['mp-qq', 'qq', 'qq', 'chooseAddress'],
  ['mp-baidu', 'swan', 'baidu', 'addEventOnCalendar'],
  ['mp-xhs', 'xhs', 'xhs', 'chooseSystemFile'],
] as const)(
  'resolves an imported host method for %s',
  (platform, host, namespace, key) => {
    const { outDir, file } = createProject()

    file('host.js', `export const { ${key}: read }=${host}`)
    file(
      'app.js',
      `import {read as r} from "./host";\nr();function local(r){r()}`,
    )
    const rule = `${namespace}/api-version` as const

    expect(
      analyze({ outDir, platform, extends: [], rules: { [rule]: 'warn' } })
        .findings,
    ).toMatchObject([
      { rule, feature: `${host}.${key}`, file: 'app.js', line: 2, column: 1 },
    ])
  },
)

it('keeps deprecation diagnostics at alias and detached method tokens', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    'const {chooseImage:pick}=wx;\npick({});\n(0,wx.chooseImage)({});',
  )
  expect(
    analyze({ outDir, extends: [], rules: { 'wechat/deprecated-api': 'warn' } })
      .findings,
  ).toMatchObject([
    { rule: 'wechat/deprecated-api', line: 2, column: 1 },
    { rule: 'wechat/deprecated-api', line: 3, column: 7 },
  ])
})
