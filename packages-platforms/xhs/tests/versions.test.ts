import { xhs } from '@mp-doctor/platform-xhs'
import { expect, it } from 'vitest'
import { analyze, core, createProject } from '#testing'
import { xhsMinimum } from '../../../scripts/xhs'
import data from '../src/data/xhs.json'

const platform = 'mp-xhs'

it('checks direct methods and native tags at exact library boundaries', () => {
  const { file, outDir } = createProject()
  const options = { outDir, platform, targets: { xhsBaseLibrary: '3.148.0' } }

  file(
    'app.js',
    'xhs.createInnerAudioContext()\nxhs.getRecorderManager()\nfunction local(xhs){xhs.getRecorderManager()}\nwx.getRecorderManager()',
  )
  file('home.xhsml', '<view/>\n  <post-note-button/>')
  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'xhs/api-version',
      line: 1,
      column: 5,
      status: 'supported',
      support: { xhsBaseLibrary: { version: '3.148.0' } },
    },
    {
      rule: 'xhs/api-version',
      line: 2,
      column: 5,
      status: 'unsupported',
      support: { xhsBaseLibrary: { version: '3.151.0' } },
    },
    {
      rule: 'xhs/component-version',
      line: 2,
      column: 3,
      status: 'supported',
      support: { xhsBaseLibrary: { version: '3.105.1' } },
    },
  ])
  file(
    'app.js',
    'if(xhs.canIUse("getRecorderManager")) xhs.getRecorderManager()',
  )
  expect(
    analyze({
      ...options,
      extends: ['xhs/strict'],
      rules: { 'xhs/api-version': ['warn', { ignoreGuarded: true }] },
    }).findings,
  ).toMatchObject([{ rule: 'xhs/component-version', severity: 'error' }])
})

it('reports every offline requirement when the target is unknown', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    Object.keys(data.apis)
      .map(name => `xhs.${name}()`)
      .join('\n'),
  )
  file(
    'home.xhsml',
    Object.keys(data.components)
      .map(name => `<${name}/>`)
      .join('\n'),
  )
  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    ...Object.entries(data.apis).map(([name, version], i) => ({
      rule: 'xhs/api-version',
      feature: `xhs.${name}`,
      line: i + 1,
      column: 5 + name.lastIndexOf('.') + 1,
      status: 'unknown',
      support: { xhsBaseLibrary: { version } },
    })),
    ...Object.entries(data.components).map(([feature, version], i) => ({
      rule: 'xhs/component-version',
      feature,
      line: i + 1,
      column: 1,
      status: 'unknown',
      support: { xhsBaseLibrary: { version } },
    })),
  ])
})

it('distinguishes base library minima from client, IDE and property versions', () => {
  const timestamp = '\u66f4\u65b0\u65f6\u95f4\uff1a'
  const library = '\u57fa\u7840\u5e93'

  expect(
    xhsMinimum(
      `${timestamp}<p>IDE &gt;= 2.3.1, ${library} &gt;= 3.107.2, client &gt;= 8.56</p>`,
    ),
  ).toBe('3.107.2')
  expect(
    xhsMinimum(
      `${timestamp}<p><strong>${library} 3.151.0 \u5f00\u59cb\u652f\u6301</strong></p>`,
    ),
  ).toBe('3.151.0')
  expect(
    xhsMinimum(
      `${timestamp}<p>${library} &gt; 3.86.x</p><p>${library} &gt;= 3.109.0</p>`,
    ),
  ).toBeUndefined()
  expect(xhsMinimum('<html></html>')).toBeUndefined()
})

it('resolves instance methods only on the matching host factory result', () => {
  const { file, outDir } = createProject()
  const options = {
    outDir,
    platform,
    extends: ['xhs/recommended'],
    targets: { xhsBaseLibrary: '3.125.4' },
  }

  file(
    'app.js',
    [
      'const fs = xhs.getFileSystemManager()',
      'const task = xhs.request({})',
      'fs.readFileSync()',
      'task["onChunkReceived"]()',
      'xhs.request({}).abort()',
      'if (task.abort) task.abort()',
      'fs.abort(); task.readFileSync(); xhs.readFileSync(); xhs.abort()',
      'function local(xhs) { const other = xhs.request(); other.abort(); xhs.request().abort() }',
      'function shadow(task) { task.abort() }',
      'let mutable = xhs.request(); mutable = another(); mutable.abort()',
      'const { nested } = xhs.request(); nested.abort()',
      'xhs["request().abort"](); wx.request().abort(); task[dynamic]()',
      'function nestedScope(xhs) { task.abort() }',
    ].join('\n'),
  )
  const matches = [
    {
      rule: 'xhs/api-version',
      line: 3,
      column: 4,
      feature: 'xhs.getFileSystemManager().readFileSync',
      status: 'supported',
    },
    {
      rule: 'xhs/api-version',
      line: 4,
      column: 6,
      feature: 'xhs.request().onChunkReceived',
      status: 'unsupported',
    },
    {
      rule: 'xhs/api-version',
      line: 5,
      column: 17,
      feature: 'xhs.request().abort',
      status: 'unsupported',
    },
    {
      rule: 'xhs/api-version',
      line: 6,
      column: 22,
      feature: 'xhs.request().abort',
      guarded: true,
    },
    {
      rule: 'xhs/api-version',
      line: 13,
      column: 34,
      feature: 'xhs.request().abort',
      status: 'unsupported',
    },
  ]

  expect(analyze(options).findings).toMatchObject(matches)
  expect(
    analyze({
      ...options,
      rules: { 'xhs/api-version': ['warn', { ignoreGuarded: true }] },
    }).findings,
  ).toMatchObject(matches.filter(match => match.guarded !== true))
})

it('checks new APIs and native tags at their documented boundaries', () => {
  const { file, outDir } = createProject()

  file('app.js', 'xhs.createReservation()\nxhs.openLivestream()')
  file('home.xhsml', '<video-player/>\n<canvas/>')
  const scan = (xhsBaseLibrary: string) =>
    analyze({ outDir, platform, targets: { xhsBaseLibrary } }).findings

  expect(scan('3.116.2')).toMatchObject([
    {
      rule: 'xhs/api-version',
      line: 1,
      column: 5,
      status: 'unsupported',
      support: { xhsBaseLibrary: { version: '3.117.0' } },
    },
    {
      rule: 'xhs/api-version',
      line: 2,
      column: 5,
      status: 'unsupported',
      support: { xhsBaseLibrary: { version: '3.120.0' } },
    },
    {
      rule: 'xhs/component-version',
      line: 1,
      column: 1,
      status: 'supported',
      support: { xhsBaseLibrary: { version: '3.115.3' } },
    },
    {
      rule: 'xhs/component-version',
      line: 2,
      column: 1,
      status: 'supported',
      support: { xhsBaseLibrary: { version: '3.116.2' } },
    },
  ])
  expect(scan('3.115.2').every(item => item.status === 'unsupported')).toBe(
    true,
  )
  file('home.json', JSON.stringify({ usingComponents: { canvas: './chart' } }))
  expect(
    scan('3.120.0').filter(item => item.rule.endsWith('-version')),
  ).toMatchObject([
    { feature: 'xhs.createReservation', status: 'supported' },
    { feature: 'xhs.openLivestream', status: 'supported' },
    { feature: 'video-player', status: 'supported' },
  ])
})

it('isolates method headings and accepts explicit file system introduction notes', () => {
  const timestamp = '\u66f4\u65b0\u65f6\u95f4\uff1a'
  const library = '\u57fa\u7840\u5e93'
  const page = `${timestamp}<h3>xhs.reserveLivestream</h3><p>${library} &gt;= 3.120.0</p><h3>xhs.openLivestream</h3><p>${library} &gt;= 3.121.0</p>`

  expect(xhsMinimum(page, 'openLivestream')).toBe('3.121.0')
  expect(xhsMinimum(page, 'replayLivestream')).toBeUndefined()
  expect(
    xhsMinimum(
      `${timestamp}<p>${library}3.125.4\u7248\u672c\u5f00\u59cb\u652f\u6301</p>`,
    ),
  ).toBe('3.125.4')
  const canvas = `${timestamp}<p>canvas\u7ec4\u4ef6 \uff083.116.2\u4e4b\u540e\u5f00\u59cb\u652f\u6301\uff09</p>`

  expect(xhsMinimum(canvas, 'canvas')).toBe('3.116.2')
  expect(xhsMinimum(canvas)).toBeUndefined()
})

it('tracks chained receivers and extracted methods at the invocation site', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    [
      'const task = xhs.request(), first = task, second = first',
      'second.abort()',
      'const { onChunkReceived: listen, abort } = second',
      'const subscribe = listen, add = subscribe',
      'function run(xhs) { add(handler) }',
      'abort()',
      'const { ["readFileSync"]: read } = xhs.getFileSystemManager()',
      'read(path)',
      'const stop = first["abort"], cancel = stop',
      'cancel()',
      'if (listen) listen(handler)',
      'stop?.()',
      'if (second.abort) second.abort()',
    ].join('\n'),
  )

  const scan = (ignoreGuarded: boolean) =>
    analyze({
      outDir,
      platform,
      extends: ['xhs/recommended'],
      targets: { xhsBaseLibrary: '3.125.4' },
      rules: { 'xhs/api-version': ['warn', { ignoreGuarded }] },
    }).findings
  const abort = 'xhs.request().abort'
  const listen = 'xhs.request().onChunkReceived'
  const rule = 'xhs/api-version'
  const matches = [
    { rule, line: 2, column: 8, feature: abort, status: 'unsupported' },
    { rule, line: 5, column: 21, feature: listen, status: 'unsupported' },
    { rule, line: 6, column: 1, feature: abort },
    {
      rule,
      line: 8,
      column: 1,
      feature: 'xhs.getFileSystemManager().readFileSync',
      status: 'supported',
    },
    { rule, line: 10, column: 1, feature: abort },
  ]

  expect(scan(false)).toMatchObject([
    ...matches,
    { rule, line: 11, column: 13, feature: listen, guarded: true },
    { rule, line: 12, column: 1, feature: abort, guarded: true },
    { rule, line: 13, column: 26, feature: abort, guarded: true },
  ])
  expect(scan(true)).toMatchObject(matches)
})

it('skips ambiguous instance origins and non-call references', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    [
      'const task = xhs.request()',
      'let alias = task; const copy = alias; alias = other; copy.abort()',
      'let { abort: stop } = task; stop = other; stop()',
      'const { abort: cancel } = task; use(cancel); new cancel()',
      'function shadow(cancel) { cancel() }',
      'function local(xhs) { const { abort } = xhs.request(); abort() }',
      'const { [key]: dynamic, unknown: fallback = other, ...rest } = task',
      'dynamic(); fallback(); rest.abort()',
      'const { nested: { abort } } = task; abort()',
      'const wrong = task.readFileSync; wrong()',
      'const a = b, b = a; a.abort(); b()',
      'const { abort: foreign } = wx.request(); foreign()',
    ].join('\n'),
  )
  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toStrictEqual([])
})

it('resolves nested literal wrappers and defaults at the selected level', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    [
      'const task = xhs.request(), box = { group: { task } }',
      'const { group: { ["task"]: { abort: stop } } } = box',
      'stop()',
      'const { group: { task: pending = other } } = box',
      'pending.onChunkReceived(handler)',
      'const { fs: { readFileSync: read } = xhs.getFileSystemManager() } = {}',
      'read(path)',
      'const [{task: { abort }}] = [{ task }]',
      'abort()',
      'const { outer: { inner: req = task } = {} } = { outer: undefined }',
      'req.abort()',
      'const { run = task.abort } = { run: void 0 }',
      'run()',
    ].join('\n'),
  )
  const rule = 'xhs/api-version'
  const feature = 'xhs.request().abort'

  expect(
    analyze({
      outDir,
      platform,
      extends: ['xhs/recommended'],
      targets: { xhsBaseLibrary: '3.125.4' },
    }).findings,
  ).toMatchObject([
    {
      rule,
      feature,
      line: 3,
      column: 1,
      guarded: false,
      status: 'unsupported',
    },
    {
      rule,
      feature: 'xhs.request().onChunkReceived',
      line: 5,
      column: 9,
      guarded: false,
    },
    {
      rule,
      feature: 'xhs.getFileSystemManager().readFileSync',
      line: 7,
      column: 1,
      status: 'supported',
      guarded: false,
    },
    { rule, feature, line: 9, column: 1 },
    { rule, feature, line: 11, column: 5 },
    { rule, feature, line: 13, column: 1, guarded: false },
  ])
})

it('distinguishes method fallbacks from receiver defaults when filtering guards', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    [
      'const task = xhs.request()',
      'const { abort = fallback } = task',
      'abort()',
      'const { task: { abort: stop = () => {} } } = { task }',
      'const cancel = stop; cancel()',
      'const { abort: raw = undefined } = task',
      'raw()',
      'const { abort: missing = null } = task',
      'missing()',
    ].join('\n'),
  )
  const scan = (ignoreGuarded: boolean) =>
    analyze({
      outDir,
      platform,
      extends: ['xhs/recommended'],
      rules: { 'xhs/api-version': ['warn', { ignoreGuarded }] },
    }).findings
  const api = {
    rule: 'xhs/api-version',
    feature: 'xhs.request().abort',
    status: 'unknown',
  }
  const unguarded = [
    { ...api, line: 7, column: 1, guarded: false },
    { ...api, line: 9, column: 1, guarded: false },
  ]

  expect(scan(false)).toMatchObject([
    { ...api, line: 3, column: 1, guarded: true },
    { ...api, line: 5, column: 22, guarded: true },
    ...unguarded,
  ])
  expect(scan(true)).toMatchObject(unguarded)
})

it('rejects uncertain wrappers, inactive defaults and unrelated nested properties', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    [
      'const task = xhs.request()',
      'const { task: { abort: a } } = {task, ...unknown}; a()',
      'const { task: { abort: b } } = {task, [key]: other}; b()',
      'const { task: { abort: c } } = {task, task: other}; c()',
      'const { task: d = task } = {task: null}; d.abort()',
      'const { task: e = task } = unknown; e.abort()',
      'const { task: { abort: f = noop } } = task; f()',
      'const { run = task.abort } = { run: noop }; run()',
      'let { task: { abort: g = noop } } = {task}; g = other; g()',
      'const { task: h } = {task: h}; h.abort()',
      'function local(xhs) { const { task: i = xhs.request() } = {}; i.abort() }',
      'const [j] = [...unknown, task]; j.abort()',
      'const box = { task }; box.task = other; const { task: { abort: k } } = box; k()',
      'const group = { box: { task } }; delete group.box.task; const { box: { task: l } } = group; l.abort()',
    ].join('\n'),
  )
  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toStrictEqual([])
})

it('follows named, default and namespace imports through explicit re-exports', () => {
  const { file, outDir } = createProject()

  file(
    'lib/source.js',
    [
      'export const task = xhs.request()',
      'export const { onChunkReceived: listen = noop } = task',
      'const fs = xhs.getFileSystemManager()',
      'export default { managers: [fs] }',
    ].join('\n'),
  )
  file(
    'lib/api.js',
    [
      "export { task as request, listen as subscribe } from './source'",
      "import group from './source'",
      'export { group as default }',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import group, { request as network, subscribe } from './lib/api'",
      "import * as api from './lib/api'",
      'const xhs = mock',
      'network.abort()',
      'const { managers: [{ readFileSync: read }] } = group',
      'read()',
      'subscribe()',
      'api.subscribe()',
      'const { request: { onChunkReceived: listen } } = api',
      'listen()',
    ].join('\n'),
  )
  const options = {
    outDir,
    platform,
    extends: ['xhs/recommended'],
    targets: { xhsBaseLibrary: '3.125.4' },
  }
  const rule = 'xhs/api-version'
  const base = { rule, file: 'app.js', guarded: false }
  const chunk = {
    ...base,
    feature: 'xhs.request().onChunkReceived',
    status: 'unsupported',
  }
  const plain = [
    { ...base, feature: 'xhs.request().abort', line: 4, column: 9 },
    {
      ...base,
      feature: 'xhs.getFileSystemManager().readFileSync',
      line: 6,
      column: 1,
      status: 'supported',
    },
    { ...chunk, line: 10, column: 1 },
  ]

  expect(analyze(options).findings).toMatchObject([
    plain[0],
    plain[1],
    { ...chunk, line: 7, column: 1, guarded: true },
    { ...chunk, line: 8, column: 5, guarded: true },
    plain[2],
  ])
  expect(
    analyze({
      ...options,
      rules: { [rule]: ['warn', { ignoreGuarded: true }] },
    }).findings,
  ).toMatchObject(plain)
})

it('tracks CommonJS exports, nested defaults and direct require receivers', () => {
  const { file, outDir } = createProject()

  file('lib/task.js', 'module.exports = xhs.request()')
  file(
    'lib/api.js',
    [
      "const task = require('./task')",
      'exports.network = { items: [task], missing: void 0 }',
      'module.exports.stop = task.abort',
    ].join('\n'),
  )
  file(
    'page.js',
    [
      "const { network: { items: [{ abort: cancel }] }, stop } = require('./lib/api')",
      'cancel()',
      'if (stop) stop()',
      "require('./lib/task').abort()",
      "require('./lib/api').stop()",
      "const backup = require('./lib/task')",
      "const { network: { missing: task = backup } } = require('./lib/api')",
      'task.abort()',
      "const { stop: safe = noop } = require('./lib/api')",
      'safe()',
      "const { network: { missing: raw = backup.abort } } = require('./lib/api')",
      'raw()',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'page.js',
    feature: 'xhs.request().abort',
    guarded: false,
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 2, column: 1 },
    { ...base, line: 3, column: 11, guarded: true },
    { ...base, line: 4, column: 23 },
    { ...base, line: 5, column: 22 },
    { ...base, line: 8, column: 6 },
    { ...base, line: 10, column: 1, guarded: true },
    { ...base, line: 12, column: 1 },
  ])
})

it('skips cyclic, shadowed, reassigned and ambiguous module origins', () => {
  const { file, outDir } = createProject()

  file('one.js', "export { task } from './two'")
  file('two.js', "export { task } from './one'")
  file('local.js', 'const xhs = mock; export default xhs.request()')
  file('changed.js', 'export let task = xhs.request(); task = mock')
  file('duplicate.js', 'exports.task = xhs.request(); exports.task = mock')
  file('deleted.js', 'exports.task = xhs.request(); delete exports.task')
  file('dynamic.js', 'exports.task = xhs.request(); exports[key] = mock')
  file('task.js', 'module.exports = xhs.request()')
  file(
    'app.js',
    [
      "import { task } from './one'",
      "import fake from './local'",
      "import { task as replaced } from './changed'",
      'task.abort(); fake.abort(); replaced.abort()',
      "require('./duplicate').task.abort()",
      "require('./deleted').task.abort()",
      "require('./dynamic').task.abort()",
      "function run(require) { require('./task').abort() }",
      "const other = require('./task'); other.abort = noop; other.abort()",
      'require(dynamic).abort()',
    ].join('\n'),
  )
  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toStrictEqual([])
})

it('resolves star exports through cycles, shared origins and explicit overrides', () => {
  const { file, outDir } = createProject()

  file(
    'lib/source.js',
    'export const task = xhs.request(); export default task',
  )
  file('lib/left.js', "export * from './source'; export * from './index'")
  file('lib/right.js', "export { task } from './source'")
  file('lib/index.js', "export * from './left'; export * from './right'")
  file('other.js', 'export const task = mock')
  file('conflict.js', "export * from './lib/index'; export * from './other'")
  file(
    'api.js',
    [
      "export * from './conflict'",
      "export { task } from './lib/source'",
      "export * as group from './lib/index'",
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import missing, { task } from './lib/index'",
      "import { task as conflict } from './conflict'",
      "import * as api from './api'",
      'task.abort()',
      'missing.abort()',
      'conflict.abort()',
      'api.task.abort()',
      'api.group.task.abort()',
      "require('./lib/index').task.abort()",
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'app.js',
    feature: 'xhs.request().abort',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 4, column: 6 },
    { ...base, line: 7, column: 10 },
    { ...base, line: 8, column: 16 },
    { ...base, line: 9, column: 29 },
  ])
})

it('traces awaited namespaces and fulfillment parameters through star exports', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request(); export default task')
  file('api.js', "export * from './source'")
  file('legacy.js', 'module.exports = xhs.request()')
  file(
    'app.js',
    [
      'async function start() {',
      'const path = `./api`',
      'const pending = import(path)',
      'const { task: { onChunkReceived: listen } } = await pending',
      'listen()',
      "const mod = await import('./source')",
      'mod.default.abort()',
      ";(await import('./api')).task.abort()",
      'pending.then(api => api.task.abort())',
      "import('./api').then(function ({ task: { onChunkReceived: safe = noop } }) {",
      'safe()',
      '})',
      "const { default: legacy } = await import('./legacy')",
      'legacy.abort()',
      '}',
    ].join('\n'),
  )
  const options = { outDir, platform, extends: ['xhs/recommended'] }
  const rule = 'xhs/api-version'
  const base = {
    rule,
    file: 'app.js',
    feature: 'xhs.request().abort',
    guarded: false,
  }
  const chunk = { ...base, feature: 'xhs.request().onChunkReceived' }
  const plain = [
    { ...chunk, line: 5, column: 1 },
    { ...base, line: 7, column: 13 },
    { ...base, line: 8, column: 31 },
    { ...base, line: 9, column: 30 },
    { ...base, line: 14, column: 8 },
  ]

  expect(analyze(options).findings).toMatchObject([
    ...plain.slice(0, 4),
    { ...chunk, line: 11, column: 1, guarded: true },
    plain[4],
  ])
  expect(
    analyze({
      ...options,
      rules: { [rule]: ['warn', { ignoreGuarded: true }] },
    }).findings,
  ).toMatchObject(plain)
})

it('skips unresolved stars, unknown paths, promises and unrelated callbacks', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file('unknown.js', "export * from './source'; export * from './missing'")
  file('hidden.js', "export * from './source'; export function task() {}")
  file(
    'app.js',
    [
      "import { task } from './unknown'",
      "import { task as hidden } from './hidden'",
      'task.abort()',
      'hidden.abort()',
      'async function start(path) {',
      "let pending = import('./source')",
      'pending = other',
      'pending.then(api => api.task.abort())',
      "import('./source').task.abort()",
      "import('./source').then(noop, api => api.task.abort())",
      "import('./source').catch(api => api.task.abort())",
      'other.then(api => api.task.abort())',
      ';(await import(path)).task.abort()',
      ';(await import(`./${path}`)).task.abort()',
      "import('./source').then(api => { api = other; api.task.abort() })",
      '}',
    ].join('\n'),
  )
  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { rule: 'xhs/missing-reference', file: 'unknown.js', line: 1, column: 27 },
  ])
})

it('accepts stable loader aliases and skips alias cycles and reassigned paths', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file('a.js', "export * from './b'")
  file('b.js', "export * from './a'")
  file(
    'app.js',
    [
      "const path = './source'",
      'const alias = path',
      'require(alias).task.abort()',
      'const pending = import(alias)',
      'const next = pending',
      'next.then(({ task }) => task.abort())',
      "let changed = './source'",
      'changed = dynamic',
      'import(changed).then(api => api.task.abort())',
      'require(changed).task.abort()',
      'const first = second, second = first',
      'import(first).then(api => api.task.abort())',
      "import('./a').then(api => api.task.abort())",
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    feature: 'xhs.request().abort',
    file: 'app.js',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 3, column: 21 },
    { ...base, line: 6, column: 30 },
  ])
})

it('traces named handlers and transformed fulfillment values at their call sites', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file('api.js', "export * from './source'")
  file(
    'app.js',
    [
      "const pending = import('./api')",
      'pending.then(use)',
      'function use({ task }) { task.abort() }',
      'const read = function (api) { api.task.abort() }',
      'const alias = read',
      'pending.then(alias)',
      'function pick(api) { const { task } = api; return task }',
      'const selected = pending.then(pick).finally(cleanup)',
      'const listen = ({ onChunkReceived: start = noop }) => start()',
      'selected.then(listen)',
      'selected.then(task => task.abort).then(stop => stop())',
      'async function run() {',
      'const task = await pending.then().then(({ task }) => task)',
      'task.abort()',
      '}',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'app.js',
    feature: 'xhs.request().abort',
    guarded: false,
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 3, column: 31 },
    { ...base, line: 4, column: 40 },
    {
      ...base,
      line: 9,
      column: 55,
      feature: 'xhs.request().onChunkReceived',
      guarded: true,
    },
    { ...base, line: 11, column: 48 },
    { ...base, line: 14, column: 6 },
  ])
})

it('skips ambiguous callback inputs, recovery branches and unresolved chains', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file(
    'app.js',
    [
      "const pending = import('./source')",
      'function shared(api) { api.task.abort() }',
      'pending.then(shared)',
      'other.then(shared)',
      'let replaced = api => api.task.abort()',
      'replaced = noop',
      'pending.then(replaced)',
      'function reject(api) { api.task.abort() }',
      'pending.then(noop, reject)',
      'pending.catch(recover).then(api => api.task.abort())',
      'pending.then(api => api, recover).then(api => api.task.abort())',
      'pending.then(api => { api.task }).then(api => api.task.abort())',
      'pending.then(api => { if (flag) return other; return api.task }).then(task => task.abort())',
      'pending.then(api => api.task).then(api => api.task.abort())',
      'pending.then(api => api.task).abort()',
      'pending.then(function* (api) { api.task.abort(); return api.task }).then(task => task.abort())',
      'export function exposed(api) { api.task.abort() }',
      'pending.then(exposed)',
      'const cycle = cycle.then(api => api)',
      'cycle.then(api => api.task.abort())',
    ].join('\n'),
  )

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toStrictEqual([])
})

it('merges repeated handlers only when all paths select the same exported instance', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file('other.js', 'export const task = xhs.request()')
  file('api.js', "export * from './source'")
  file(
    'app.js',
    [
      'function use({ task }) { task.abort() }',
      'const alias = use',
      "import('./source').then(use)",
      "import('./api').then(alias)",
      'const mixed = api => api.task.abort()',
      "import('./source').then(mixed)",
      "import('./other').then(mixed)",
      'const pick = api => api.task',
      "import('./source').then(pick).then(task => task.abort())",
      "import('./api').then(pick).then(task => task.abort())",
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'app.js',
    feature: 'xhs.request().abort',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 1, column: 31 },
    { ...base, line: 9, column: 49 },
    { ...base, line: 10, column: 46 },
  ])
})

it('resolves imported callbacks and projections relative to their defining scripts', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file(
    'lib/handlers.js',
    [
      'export function use({ task }) { task.abort() }',
      'export default api => api.task',
      'export const listen = ({ onChunkReceived: start = noop }) => start()',
    ].join('\n'),
  )
  file(
    'lib/index.js',
    "export { default as pick } from './handlers'; export * from './handlers'",
  )
  file(
    'a.js',
    [
      "import { use as read, pick } from './lib/index'",
      "import * as handlers from './lib/handlers'",
      "const pending = import('./source')",
      'pending.then(read)',
      'pending.then(pick).then(handlers.listen)',
    ].join('\n'),
  )
  file(
    'pages/b.js',
    [
      "import select, { use } from '../lib/handlers'",
      "const pending = import('../source')",
      'pending.then(use)',
      'pending.then(select).then(task => task.abort())',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'lib/handlers.js',
    feature: 'xhs.request().abort',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 1, column: 38 },
    {
      ...base,
      line: 3,
      column: 62,
      feature: 'xhs.request().onChunkReceived',
      guarded: true,
    },
    { ...base, file: 'pages/b.js', line: 4, column: 40 },
  ])
})

it('rejects imported handlers with unrelated calls, unknown promises or conflicting inputs', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file('other.js', 'export const task = xhs.request()')
  file(
    'handlers.js',
    [
      'export const mixed = api => api.task.abort()',
      'export const called = api => api.task.abort()',
      'export const unknown = api => api.task.abort()',
    ].join('\n'),
  )
  file(
    'a.js',
    [
      "import { mixed, called, unknown } from './handlers'",
      "const pending = import('./source')",
      'pending.then(mixed)',
      'pending.then(called)',
      'pending.then(unknown)',
    ].join('\n'),
  )
  file(
    'b.js',
    [
      "import { mixed, called, unknown } from './handlers'",
      "import('./other').then(mixed)",
      'called(other)',
      'other.then(unknown)',
    ].join('\n'),
  )

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toStrictEqual([])
})

it('keeps each imported projection bound to its own promise chain', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file('other.js', 'export const task = other.request()')
  file('pick.js', 'module.exports = ({ task }) => task')
  file(
    'app.js',
    [
      "const pick = require('./pick')",
      "import('./source').then(pick).then(task => task.abort())",
      "import('./other').then(pick).then(task => task.abort())",
    ].join('\n'),
  )

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    {
      rule: 'xhs/api-version',
      file: 'app.js',
      line: 2,
      column: 49,
      feature: 'xhs.request().abort',
    },
  ])
})

it('revisits an unchanged handler when another script starts using it', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(xhs)
  const options = { outDir, extends: ['xhs/recommended'] }

  file('source.js', 'export const task = xhs.request()')
  file('handlers.js', 'exports.use = api => api.task.abort()')
  expect(rebuild(options).findings).toStrictEqual([])
  file(
    'new.js',
    "const { use } = require('./handlers'); import('./source').then(use)",
  )
  expect(rebuild(options).findings).toMatchObject([
    {
      rule: 'xhs/api-version',
      file: 'handlers.js',
      line: 1,
      column: 31,
      feature: 'xhs.request().abort',
    },
  ])
  file('new.js', "const { use } = require('./handlers'); other.then(use)")
  expect(rebuild(options).findings).toStrictEqual([])
})

it('traces positional arguments and destructured methods through ordinary calls', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file(
    'lib/use.js',
    [
      'export function run(label, { tasks: [task] }) {',
      '  task.abort()',
      '  listen(task.onChunkReceived)',
      '}',
      'function listen(start) { start() }',
      'export const guarded = ({ abort: stop = noop }) => stop()',
    ].join('\n'),
  )
  file('lib/index.js', "export * from './use'")
  file(
    'app.js',
    [
      "import { task } from './source'",
      "import { run as invoke, guarded } from './lib/index'",
      'const alias = invoke',
      "alias('first', { tasks: [task] })",
      'guarded(task)',
      'function local(value) { value.abort() }',
      'local(task)',
      'local(task)',
    ].join('\n'),
  )
  file(
    'pages/b.js',
    [
      "import * as handlers from '../lib/use'",
      "const { task } = require('../source')",
      "handlers.run('second', { tasks: [task] })",
    ].join('\n'),
  )

  const base = {
    rule: 'xhs/api-version',
    file: 'lib/use.js',
    feature: 'xhs.request().abort',
    guarded: false,
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, file: 'app.js', line: 6, column: 31 },
    { ...base, line: 2, column: 8 },
    { ...base, line: 5, column: 26, feature: 'xhs.request().onChunkReceived' },
    { ...base, line: 6, column: 52, guarded: true },
  ])
})

it('keeps nested return values specific to each caller across module boundaries', () => {
  const { file, outDir } = createProject()

  file('lib/pick.js', 'module.exports = (label, { task }) => task')
  file(
    'lib/wrap.js',
    [
      "const pick = require('./pick')",
      "export function wrap(task) { const selected = pick('item', { task }); return { selected } }",
      'export const method = value => wrap(value).selected.abort',
      'export default function create() { return xhs.request() }',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import create, * as helpers from './lib/wrap'",
      'const task = create()',
      'helpers.wrap(task).selected.abort()',
      'helpers.wrap(other).selected.abort()',
      'const stop = helpers.method(task)',
      'stop()',
      'helpers.method(other)()',
      'helpers.method(task)()',
      'const identity = value => value',
      'identity(identity(task)).abort()',
      'function shadow(xhs) { create().abort() }',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'app.js',
    feature: 'xhs.request().abort',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 3, column: 29 },
    { ...base, line: 6, column: 1 },
    { ...base, line: 8, column: 1 },
    { ...base, line: 10, column: 26 },
    { ...base, line: 11, column: 33 },
  ])
})

it('combines ordinary calls with dynamic import fulfillment handlers', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file(
    'helpers.js',
    [
      'export const pick = api => api.task',
      'export function use(task) { task.abort() }',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import * as api from './source'",
      "import { pick, use } from './helpers'",
      'use(pick(api))',
      "import('./source').then(pick).then(use)",
      "import('./source').then(mod => pick(mod)).then(task => task.abort())",
    ].join('\n'),
  )
  const base = { rule: 'xhs/api-version', feature: 'xhs.request().abort' }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, file: 'app.js', line: 5, column: 61 },
    { ...base, file: 'helpers.js', line: 2, column: 34 },
  ])
})

it('skips conflicting inputs, unstable functions, spreads and opaque returns', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file(
    'app.js',
    [
      "import { task } from './source'",
      'function mixed(arg) { arg.abort() }',
      'mixed(task)',
      'mixed(other)',
      'const missing = (label, arg) => arg.abort()',
      'missing(task)',
      'const spread = (label, arg) => arg.abort()',
      'spread(...items, task)',
      'function mutate(arg) { arg = other; arg.abort() }',
      'mutate(task)',
      'let replaced = value => value',
      'replaced = unknown',
      'replaced(task).abort()',
      'function choose(arg) { if (flag) return other; return arg }',
      'choose(task).abort()',
      'async function later(arg) { return arg }',
      'later(task).abort()',
      'function* stream(arg) { return arg }',
      'stream(task).abort()',
      'function first(arg) { return second(arg) }',
      'function second(arg) { return first(arg) }',
      'first(task).abort()',
      'const changed = (arg) => { arg.abort = noop; arg.abort() }',
      'changed(task)',
      'function shadow(xhs) { return xhs.request() }',
      'shadow(other).abort()',
    ].join('\n'),
  )

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toStrictEqual([])
})

it('evaluates parameter defaults in the defining scope and keeps nested calls separate', () => {
  const { file, outDir } = createProject()

  file('lib/source.js', 'export const task = xhs.request()')
  file(
    'lib/helpers.js',
    [
      "import { task } from './source'",
      'export const pick = (value, selected = value) => selected',
      'export function read({ value } = { value: task }) { return value }',
      'const identity = arg => arg',
      'export const wrapped = arg => identity(arg)',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import { pick, read, wrapped } from './lib/helpers'",
      "import { task } from './lib/source'",
      'pick(task).abort()',
      'pick(other, task).abort()',
      'pick(task, other).abort()',
      'read().abort()',
      'read(undefined).abort()',
      'read({ value: other }).abort()',
      'wrapped(wrapped(task)).abort()',
      'function shadow(undefined) { read(undefined).abort() }',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'app.js',
    feature: 'xhs.request().abort',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 3, column: 12 },
    { ...base, line: 4, column: 19 },
    { ...base, line: 6, column: 8 },
    { ...base, line: 7, column: 17 },
    { ...base, line: 9, column: 24 },
  ])
})

it('refreshes direct callers and returned instances across incremental builds', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(xhs)
  const options = { outDir, extends: ['xhs/recommended'] }

  file('use.js', 'exports.use = task => task.abort()')
  file('create.js', 'module.exports = () => xhs.request()')
  file(
    'app.js',
    [
      "const create = require('./create')",
      "const { use } = require('./use')",
      'use(create())',
      'create().abort()',
    ].join('\n'),
  )
  const expected = [
    { rule: 'xhs/api-version', file: 'app.js', line: 4, column: 10 },
    { rule: 'xhs/api-version', file: 'use.js', line: 1, column: 28 },
  ]

  expect(rebuild(options).findings).toMatchObject(expected)
  file('other.js', "require('./use').use(other)")
  expect(rebuild(options).findings).toMatchObject(expected.slice(0, 1))
  file('create.js', 'module.exports = () => other.request()')
  expect(rebuild(options).findings).toStrictEqual([])
})

it('preserves method defaults and skips reassigned exported functions', () => {
  const { file, outDir } = createProject()

  file(
    'lib.js',
    [
      'export function invoke(stop = noop) { stop() }',
      'export const first = tasks => tasks[0]',
      'export function changed(task) { return task }',
      'changed = other',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import { invoke, first, changed } from './lib'",
      'const task = xhs.request()',
      'invoke(task.abort)',
      'first([task]).abort()',
      'changed(task).abort()',
    ].join('\n'),
  )
  const base = { rule: 'xhs/api-version', feature: 'xhs.request().abort' }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, file: 'app.js', line: 4, column: 15, guarded: false },
    { ...base, file: 'lib.js', line: 1, column: 39, guarded: true },
  ])
})

it('adopts async returns across modules without unwrapping raw promises or nested properties', () => {
  const { file, outDir } = createProject()

  file('lib/source.js', 'export const task = xhs.request()')
  file(
    'lib/load.js',
    [
      "export async function load() { return import('./source') }",
      'export async function select(pending) { const { task } = await pending; return task }',
      'export const wrap = async value => ({ value })',
      'export const adopt = async task => Promise.resolve(task)',
    ].join('\n'),
  )
  file('index.js', "export * from './lib/load'")
  file(
    'app.js',
    [
      "import { load, select, wrap, adopt } from './index'",
      'async function run() {',
      'const pending = select(load())',
      'pending.abort()',
      'const task = await pending',
      'task.abort()',
      'const { abort: stop } = await adopt(task)',
      'stop()',
      'const box = await wrap(pending)',
      'box.value.abort()',
      ';(await box.value).abort()',
      ';(await load()).task.abort()',
      'select(load()).then(task => task.abort())',
      'const { onChunkReceived: listen = noop } = await select(load())',
      'listen()',
      '}',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'app.js',
    feature: 'xhs.request().abort',
    guarded: false,
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 6, column: 6 },
    { ...base, line: 8, column: 1 },
    { ...base, line: 11, column: 20 },
    { ...base, line: 12, column: 22 },
    { ...base, line: 13, column: 34 },
    {
      ...base,
      line: 15,
      column: 1,
      feature: 'xhs.request().onChunkReceived',
      guarded: true,
    },
  ])
})

it('merges nested returns and conditional expressions only after selecting the method', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file(
    'helpers.js',
    [
      'export function pick(flag, left, right) {',
      '  if (flag) { if (other) return { task: left }; return { task: right } }',
      '  else { const task = left; return { task } }',
      '  return unknown',
      '}',
      'export const method = (a, b) => flag ? a.abort : b.abort',
      'export function select(task) {',
      '  switch (mode) { case 0: case 1: return task; default: return flag ? task : task }',
      '}',
      'export function checked(task) { if (!task) throw error; return task }',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import { task } from './source'",
      "import { pick, method, select, checked } from './helpers'",
      'const alias = task',
      'pick(flag, task, alias).task.abort()',
      'pick(flag, task, other).task.abort()',
      'const stop = method(alias, task)',
      'stop()',
      'method(task, other)()',
      'select(task).abort()',
      'checked(task).abort()',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'app.js',
    feature: 'xhs.request().abort',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 4, column: 30 },
    { ...base, line: 7, column: 1 },
    { ...base, line: 9, column: 14 },
    { ...base, line: 10, column: 15 },
  ])
})

it('propagates conditional fulfillment results through async callbacks, aliases and finally', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file(
    'helpers.js',
    [
      "const { task } = require('./source')",
      'exports.read = async function () { if (flag) return task; return await Promise.resolve(task) }',
      'exports.pick = async value => { if (flag) return value; return Promise.resolve(value) }',
      'exports.use = value => value.abort()',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "const { read, pick, use } = require('./helpers')",
      'const pending = read()',
      'pending.then(pick).finally(cleanup).then(use)',
      'pending.then(async value => flag ? value : pick(value)).then(task => task.abort())',
      'async function run() {',
      'const stop = await pending.then(task => flag ? task.abort : task.abort)',
      'stop()',
      '}',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    file: 'app.js',
    feature: 'xhs.request().abort',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 4, column: 75 },
    { ...base, line: 7, column: 1 },
    { ...base, file: 'helpers.js', line: 4, column: 30 },
  ])
})

it('rejects missing, incompatible, unconsumed and cyclic return paths', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file('other.js', 'export const task = xhs.request()')
  file(
    'app.js',
    [
      "import { task } from './source'",
      "import { task as other } from './other'",
      'async function run() {',
      'async function conflict() { if (flag) return task; return other }',
      'const partial = async () => { if (flag) return task }',
      'const empty = () => { if (flag) return; return task }',
      'const different = () => flag ? task.abort : task.onChunkReceived',
      'const recursive = async () => flag ? task : recursive()',
      'const cyclic = flag ? task : cyclic',
      'const load = async () => task',
      'const plain = () => task',
      'const shadow = async Promise => Promise.resolve(task)',
      ';(await conflict()).abort()',
      ';(await partial()).abort()',
      'empty().abort()',
      'different()()',
      ';(await recursive()).abort()',
      'cyclic.abort()',
      'load().abort()',
      'load().then(x => x).abort()',
      'plain().then(value => value.abort())',
      'load().catch(recover).then(value => value.abort())',
      'load().then(value => value, recover).then(value => value.abort())',
      'otherPromise.then(() => task).then(value => value.abort())',
      ';(await shadow(other)).abort()',
      '}',
    ].join('\n'),
  )

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toStrictEqual([])
})

it('validates imported promise receivers even when the handler ignores its argument', () => {
  const { file, outDir } = createProject()

  file(
    'lib.js',
    [
      'export const task = xhs.request()',
      'const load = async () => task',
      'export const pending = load()',
      'export const relay = input => flag ? input : pending',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import { pending, relay, task } from './lib'",
      'pending.then(value => value.abort).then(stop => stop())',
      'relay(pending).then(() => task).then(value => value.abort())',
      'relay(other).then(() => task).then(value => value.abort())',
      'pending.then(value => value.then(item => item.abort()))',
      'async function run() {',
      '  const plain = await pending',
      '  plain.then(value => value.abort())',
      '}',
    ].join('\n'),
  )

  const base = {
    rule: 'xhs/api-version',
    feature: 'xhs.request().abort',
    file: 'app.js',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 2, column: 49 },
    { ...base, line: 3, column: 53 },
  ])
})

it('refreshes async branches when an imported alternative changes between builds', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(xhs)
  const options = { outDir, extends: ['xhs/recommended'] }
  const forwarded = "export { task as alternative } from './source'"

  file('source.js', 'export const task = xhs.request()')
  file('alternative.js', forwarded)
  file(
    'load.js',
    [
      "import { task } from './source'",
      "import { alternative } from './alternative'",
      'export default async function load() { if (flag) return task; return alternative }',
    ].join('\n'),
  )
  file('app.js', "import load from './load'\nload().then(task => task.abort())")
  const expected = [
    {
      rule: 'xhs/api-version',
      feature: 'xhs.request().abort',
      file: 'app.js',
      line: 2,
      column: 26,
    },
  ]

  expect(rebuild(options).findings).toMatchObject(expected)
  file('alternative.js', 'export const alternative = xhs.request()')
  expect(rebuild(options).findings).toStrictEqual([])
  file('alternative.js', forwarded)
  expect(rebuild(options).findings).toMatchObject(expected)
})

it('shares repeated conditional bindings but keeps shadowed returns separate', () => {
  const { file, outDir } = createProject()
  const branches = Array.from(
    { length: 30 },
    (_, i) => `const v${i + 1} = flag ? v${i} : v${i}`,
  )

  file(
    'lib.js',
    [
      'const v0 = xhs.request()',
      ...branches,
      'export async function load() { return v30 }',
      'export function conflict() { if (flag) { const v30 = other; return v30 } return v30 }',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import { load, conflict } from './lib'",
      'load().then(task => task.abort())',
      'conflict().abort()',
    ].join('\n'),
  )

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    {
      rule: 'xhs/api-version',
      feature: 'xhs.request().abort',
      file: 'app.js',
      line: 2,
      column: 26,
    },
  ])
})

it('merges try and catch outcomes with shared tails and overriding finalizers', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file(
    'helpers.js',
    [
      "import { task } from './source'",
      'export function same(value) { try { risky(); return value } catch { return task } }',
      'export function tail() { try { risky(); return task } catch { log() } return task }',
      'export function rethrow() { try { risky(); return task } catch (error) { throw error } }',
      'export function replace() { try { return other } finally { return task } }',
      'export function nested() { try { try { throw error } finally { log() } } catch { return task } }',
      'export function conditional() { try { return task } finally { if (flag) return task } }',
      'export async function recover() { try { return await Promise.reject(error) } catch { return task } finally { cleanup() } }',
      'export function method() { try { return } finally { return task.abort } }',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import * as api from './helpers'",
      "import { task } from './source'",
      'api.same(task).abort()',
      'api.same(other).abort()',
      'api.tail().abort()',
      'api.rethrow().abort()',
      'api.replace().abort()',
      'api.nested().abort()',
      'api.conditional().abort()',
      'api.recover().then(task => task.abort())',
      'api.method()()',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    feature: 'xhs.request().abort',
    file: 'app.js',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 3, column: 16 },
    { ...base, line: 5, column: 12 },
    { ...base, line: 6, column: 15 },
    { ...base, line: 7, column: 15 },
    { ...base, line: 8, column: 14 },
    { ...base, line: 9, column: 19 },
    { ...base, line: 10, column: 33 },
    { ...base, line: 11, column: 1 },
  ])
})

it('traces imported recovery handlers and retains the original value after promise cleanup', () => {
  const { file, outDir } = createProject()

  file('lib/source.js', 'export const task = xhs.request()')
  file(
    'lib/recover.js',
    [
      "import { task } from './source'",
      'export default async function restore() { if (flag) return task; return Promise.resolve(task) }',
      'export function rethrow(error) { throw error }',
      'export const retry = error => Promise.reject(error)',
      'export const failed = async () => { throw error }',
      'export const cleanup = () => other',
    ].join('\n'),
  )
  file(
    'index.js',
    "export { default as restore } from './lib/recover'; export * from './lib/recover'",
  )
  file(
    'app.js',
    [
      "import { task } from './lib/source'",
      "import { restore, rethrow, retry, failed, cleanup } from './index'",
      'const pending = Promise.resolve(task)',
      'async function run() {',
      'const recovered = await pending.catch(restore)',
      'recovered.abort()',
      'const fromFailure = await failed().catch(restore)',
      'fromFailure.abort()',
      'const { abort: guarded = noop } = await pending.then(null, restore)',
      'guarded()',
      '}',
      'pending.then(value => value, restore).then(value => value.abort())',
      'pending.catch(rethrow).finally(cleanup).then(value => value.abort())',
      'pending.catch(retry).then(value => value.abort())',
      'Promise.reject(error).then(() => other, restore).then(task => task.abort())',
      'failed().then(() => other).catch(restore).then(task => task.abort())',
      'pending.then(() => { throw error }).catch(restore).then(task => task.abort())',
      'Promise.reject(error).catch(rethrow).catch(restore).then(task => task.abort())',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    feature: 'xhs.request().abort',
    file: 'app.js',
    guarded: false,
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 6, column: 11 },
    { ...base, line: 8, column: 13 },
    { ...base, line: 10, column: 1, guarded: true },
    { ...base, line: 12, column: 59 },
    { ...base, line: 13, column: 61 },
    { ...base, line: 14, column: 42 },
    { ...base, line: 15, column: 68 },
    { ...base, line: 16, column: 61 },
    { ...base, line: 17, column: 70 },
    { ...base, line: 18, column: 71 },
  ])
})

it('skips conflicting recovery values, missing returns, error parameters and rejected chains', () => {
  const { file, outDir } = createProject()

  file('source.js', 'export const task = xhs.request()')
  file(
    'app.js',
    [
      "import { task } from './source'",
      'const other = xhs.request()',
      'function conflict() { try { risky(); return task } catch { return other } }',
      'function partial() { try { risky(); return task } catch { log() } }',
      'function overridden() { try { return task } finally { return } }',
      'function stopped() { try { return task } finally { throw error } }',
      'function mixed() { try { return task } finally { if (flag) return other } }',
      'function caught() { try { throw error } catch (task) { return task } }',
      'conflict().abort()',
      'partial().abort()',
      'overridden().abort()',
      'stopped().abort()',
      'mixed().abort()',
      'caught().abort()',
      'const pending = Promise.resolve(task)',
      'pending.catch(() => other).then(value => value.abort())',
      'pending.then(value => value, () => other).then(value => value.abort())',
      'pending.catch(() => {}).then(value => value.abort())',
      'pending.catch(error => error).then(value => value.abort())',
      'pending.catch(() => task).abort()',
      'pending.finally(() => { throw error }).then(value => value.abort())',
      'pending.finally(() => Promise.reject(error)).then(() => task).then(value => value.abort())',
      'Promise.reject(error).then(() => task).then(value => value.abort())',
      'Promise.reject(error).catch(error => error).then(value => value.abort())',
      'unknown.catch(() => task).then(value => value.abort())',
      'function shadow(Promise) { Promise.reject(error).catch(() => task).then(value => value.abort()) }',
      'stopped().catch(() => task).then(value => value.abort())',
    ].join('\n'),
  )

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toStrictEqual([])
})

it('distinguishes awaited exceptions from returned rejections and failed cleanup', () => {
  const { file, outDir } = createProject()

  file(
    'helpers.js',
    [
      'export const task = xhs.request()',
      'export async function deferred() { try { return Promise.reject() } catch { return task } }',
      'export async function caught() { try { await Promise.reject(); return other } catch { return task } }',
      'export async function cleanup() { try { return task } finally { await Promise.reject() } }',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import { task, deferred, caught, cleanup } from './helpers'",
      'deferred().then(t => t.abort())',
      'caught().then(t => t.abort())',
      'cleanup().then(t => t.abort())',
      'Promise.resolve(other).finally(cleanup).catch(() => task).then(t => t.abort())',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    feature: 'xhs.request().abort',
    file: 'app.js',
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 3, column: 22 },
    { ...base, line: 5, column: 71 },
  ])
})

it('refreshes CommonJS rejection handlers between incremental scans', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(xhs)
  const options = { outDir, extends: ['xhs/recommended'] }

  file('source.js', 'exports.task = xhs.request()')
  file('recover.js', "exports.restore = () => require('./source').task")
  file(
    'app.js',
    [
      "const { restore } = require('./recover')",
      "const { task } = require('./source')",
      'Promise.resolve(task).catch(restore).then(t => t.abort())',
    ].join('\n'),
  )
  const expected = [
    {
      rule: 'xhs/api-version',
      feature: 'xhs.request().abort',
      file: 'app.js',
      line: 3,
      column: 50,
    },
  ]

  expect(rebuild(options).findings).toMatchObject(expected)
  file('recover.js', 'exports.restore = () => xhs.request()')
  expect(rebuild(options).findings).toStrictEqual([])
  file('recover.js', 'exports.restore = error => { throw error }')
  expect(rebuild(options).findings).toMatchObject(expected)
})

it('tracks Promise.all positions through imports, async returns and named destructuring handlers', () => {
  const { file, outDir } = createProject()

  file('api.js', 'export const task = xhs.request()')
  file(
    'helpers.js',
    [
      "import { task } from './api'",
      'export const inputs = [other, Promise.resolve(task), { task }, task.abort]',
      'export async function load(values) { return Promise.all(values) }',
      'export function select([, task]) { return task }',
      'export function stop([, { abort }]) { abort() }',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "import { inputs, load, select, stop } from './helpers'",
      'async function run() {',
      'const results = await load(inputs)',
      'results[1].abort()',
      'results[0].abort()',
      'const [, { abort: cancel = noop }, { task }, method] = results',
      'cancel()',
      'task.abort()',
      'method()',
      '}',
      'load(inputs).then(stop)',
      'Promise.all(inputs).then(select).then(t => t.abort())',
      "Promise.all([import('./api')]).then(([{ task }]) => task.abort())",
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    feature: 'xhs.request().abort',
    file: 'app.js',
    guarded: false,
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 4, column: 12 },
    { ...base, line: 7, column: 1, guarded: true },
    { ...base, line: 8, column: 6 },
    { ...base, line: 9, column: 1 },
    { ...base, line: 12, column: 46 },
    { ...base, line: 13, column: 58 },
    { ...base, file: 'helpers.js', line: 5, column: 39 },
  ])
})

it('unwraps only the value of each settled input across CommonJS and nested aggregates', () => {
  const { file, outDir } = createProject()

  file(
    'api.js',
    [
      'const task = xhs.request()',
      'const fail = async () => { throw task }',
      'const inputs = [fail(), Promise.resolve(task), task]',
      'exports.load = () => Promise.allSettled(inputs)',
    ].join('\n'),
  )
  file(
    'app.js',
    [
      "const { load } = require('./api')",
      'async function run() {',
      'const rows = await load()',
      'rows[1].value.abort()',
      'const [, { value: { abort: stop = noop } }, { value: task }] = rows',
      'stop()',
      'task.abort()',
      'const [[, { value }]] = await Promise.all([load()])',
      'value.abort()',
      '}',
      'load().then(([, { value }]) => value.abort())',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    feature: 'xhs.request().abort',
    file: 'app.js',
    guarded: false,
  }

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toMatchObject([
    { ...base, line: 4, column: 15 },
    { ...base, line: 6, column: 1, guarded: true },
    { ...base, line: 7, column: 6 },
    { ...base, line: 9, column: 7 },
    { ...base, line: 11, column: 38 },
  ])
})

it('skips ambiguous positions, rejected inputs, invalid settled fields and unconsumed promises', () => {
  const { file, outDir } = createProject()

  file('api.js', 'export const task = xhs.request()')
  file(
    'app.js',
    [
      "import { task } from './api'",
      'async function run() {',
      'const rows = await Promise.allSettled([task, Promise.reject(task)])',
      'rows[0].abort()',
      'rows[0].reason.abort()',
      'rows[0].status.abort()',
      'rows[1].value.abort()',
      'rows[1].reason.abort()',
      'rows[index].value.abort()',
      'Promise.all([task])[0].abort()',
      '(await Promise.all([task]))[index].abort()',
      '(await Promise.all([...values, task]))[1].abort()',
      '(await Promise.all([{ nested: Promise.resolve(task) }]))[0].nested.abort()',
      '(await Promise.all([Promise.resolve(task)]))[0].then(t => t.abort())',
      'const inputs = [task]',
      'inputs[0] = other',
      '(await Promise.all(inputs))[0].abort()',
      '}',
      'Promise.all([task, Promise.reject(error)]).then(([t]) => t.abort())',
      'Promise.all([Promise.reject(error)]).then(() => task).then(t => t.abort())',
      'function shadow(Promise) { Promise.allSettled([task]).then(([r]) => r.value.abort()) }',
    ].join(';\n'),
  )

  expect(
    analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings,
  ).toStrictEqual([])
})

it('refreshes aggregate recovery and settled defaults when imported inputs change', () => {
  const { file, outDir } = createProject()
  const rebuild = core.createIncrementalAnalyzer(xhs)
  const options = { outDir, extends: ['xhs/recommended'] }

  file('api.js', 'export const task = xhs.request()')
  file('inputs.js', 'export const inputs = [Promise.reject(error), other]')
  file(
    'app.js',
    [
      "import { inputs } from './inputs'",
      "import { task } from './api'",
      'async function run() {',
      'const [, recovered] = await Promise.all(inputs).catch(() => [null, task])',
      'recovered.abort()',
      'const [{ value: selected = task }] = await Promise.allSettled(inputs)',
      'selected.abort()',
      'const [{ value: missing } = { value: task }] = await Promise.allSettled([,])',
      'missing.abort()',
      '}',
    ].join('\n'),
  )
  const base = {
    rule: 'xhs/api-version',
    feature: 'xhs.request().abort',
    file: 'app.js',
  }
  const expected = [
    { ...base, line: 5, column: 11 },
    { ...base, line: 7, column: 10 },
  ]

  expect(rebuild(options).findings).toMatchObject(expected)
  file('inputs.js', 'export const inputs = [other, other]')
  expect(rebuild(options).findings).toStrictEqual([])
  file(
    'inputs.js',
    "import { task } from './api'; export const inputs = [task, task]",
  )
  expect(rebuild(options).findings).toMatchObject(expected)
})

it('checks detached imports and rejects conflicting callback and async return origins', () => {
  const { file, outDir } = createProject()

  file(
    'helpers.js',
    'export const use = x => x.abort()\nexport const read = async (a,b) => a ?? b',
  )
  const scan = (other: string) => {
    file(
      'app.js',
      [
        "import * as lib from './helpers'",
        'const task = xhs.request()',
        'Promise.resolve(task).then(lib.use)',
        `(0,lib.use)(${other})`,
        `(0,lib.read)(task,${other}).then(x => x.abort())`,
      ].join(';\n'),
    )

    return analyze({ outDir, platform, extends: ['xhs/recommended'] }).findings
  }
  const base = { rule: 'xhs/api-version', feature: 'xhs.request().abort' }

  expect(scan('task')).toMatchObject([
    { ...base, file: 'app.js', line: 5, column: 37 },
    { ...base, file: 'helpers.js', line: 1, column: 27 },
  ])
  expect(scan('other')).toStrictEqual([])
})
