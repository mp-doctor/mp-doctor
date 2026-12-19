import { expect, it } from 'vitest'
import { core, createProject } from '#testing'
import alipay from '../../alipay/src/data/alipay.json'
import baidu from '../../baidu/src/data/baidu.json'
import douyin from '../../douyin/src/data/douyin.json'
import qq from '../../qq/src/data/qq.json'
import wechat from '../../wechat/src/data/wechat.json'
import xhs from '../../xhs/src/data/xhs.json'
import { platforms } from '../src/platforms'

const tables = {
  'mp-weixin': wechat,
  'mp-toutiao': douyin.apis,
  'mp-alipay': alipay.apis,
  'mp-qq': qq.apis,
  'mp-baidu': baidu.apis,
  'mp-xhs': xhs.apis,
}

it.each(platforms)('checks each published API threshold on $name', adapter => {
  const { outDir, file } = createProject()
  const { global, rule } = adapter.host!
  const entries = Object.entries(tables[adapter.name])
  const calls = entries.map(([name]) => `${global}.${name}();`).join('\n')

  file('app.js', `${calls}\nfunction local(${global}) {\n${calls}\n}`)
  const { findings } = core.analyze(adapter, {
    outDir,
    extends: [],
    rules: { [rule]: 'warn' },
    targets: { [adapter.target]: '0.1.0' },
  })

  expect(findings.filter(item => item.line > entries.length)).toStrictEqual([])
  const matches = findings.filter(
    item => item.feature === `${global}.${entries[item.line - 1]?.[0]}`,
  )

  expect(matches).toHaveLength(entries.length)

  for (const [index, [name, version]] of entries.entries()) {
    expect(matches[index]).toMatchObject({
      rule,
      feature: `${global}.${name}`,
      line: index + 1,
      column: global.length + 2 + name.lastIndexOf('.') + 1,
      status: 'unsupported',
      support: { [adapter.target]: { version } },
    })
  }
})

it.each(platforms)(
  'assigns missing component diagnostics by manifest on $name',
  adapter => {
    const { outDir, file } = createProject()
    const namespace = adapter.host!.rule.split('/')[0]
    const invalid = `${namespace}/invalid-component` as const
    const missing = `${namespace}/missing-reference` as const

    file('a.json', '{"usingComponents":{"card":"./card"}}')
    file('b.json', '{"usingComponents":{"card":"./card"}}')
    const options = {
      outDir,
      extends: [],
      rules: { [invalid]: 'error' as const },
      overrides: [{ files: ['a.json'], rules: { [missing]: 'warn' as const } }],
    }

    expect(core.analyze(adapter, options).findings).toMatchObject([
      { rule: missing, file: 'a.json', line: 1, column: 28 },
      { rule: invalid, file: 'b.json', line: 1, column: 28 },
    ])
    file('card.js', '')
    file('card.json', '{"component":true}')
    file(`card${adapter.extensions!.templates![0]}`, '<view/>')
    expect(core.analyze(adapter, options).findings).toStrictEqual([])
  },
)

it.each(platforms)(
  'requires an object for app.json and component declarations on $name',
  adapter => {
    const { outDir, file } = createProject()
    const scan = () =>
      core.analyze(adapter, {
        outDir,
        extends: [],
        rules: { 'parse/error': 'error' },
      }).findings

    file('data.json', '[]')
    file('app.json', '[]')
    expect(scan()).toMatchObject([
      { rule: 'parse/error', file: 'app.json', line: 1, column: 1 },
    ])
    file('app.json', '{"usingComponents":[]}')
    expect(scan()).toMatchObject([
      { rule: 'parse/error', file: 'app.json', line: 1, column: 20 },
    ])
    file('app.json', '{"usingComponents":{}}')
    expect(scan()).toStrictEqual([])
  },
)

it.each(platforms)('retains literal component names on $name', adapter => {
  const { outDir, file } = createProject()
  const namespace = adapter.host!.rule.split('/')[0]
  const rule = `${namespace}/missing-reference` as const
  const scan = () =>
    core.analyze(adapter, {
      outDir,
      extends: [],
      rules: { [rule]: 'error' },
    }).findings

  file('app.json', '{"usingComponents":{"constructor":"./card"}}')
  expect(scan()).toMatchObject([
    { rule, file: 'app.json', line: 1, column: 35 },
  ])
  file('card.js', '')
  expect(scan()).toStrictEqual([])
})
