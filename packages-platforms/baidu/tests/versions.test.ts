import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'
import { baiduMinimum } from '../../../scripts/baidu'
import data from '../src/data/baidu.json'

const platform = 'mp-baidu'

it('compares Baidu versions numerically and skips client or event changes', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    'swan.checkSession()\nswan.getPerformance()\nswan.getEnvInfoSync()',
  )
  file('home.swan', '<canvas/>\n  <login/>\n<rich-text-input/>\n<live-player/>')
  const options = { outDir, platform, targets: { baiduBaseLibrary: '3.850.1' } }

  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'baidu/api-version',
      feature: 'swan.getPerformance',
      line: 2,
      column: 6,
      status: 'supported',
      support: { baiduBaseLibrary: { version: '3.850.1' } },
    },
    {
      rule: 'baidu/component-version',
      feature: 'login',
      line: 2,
      column: 3,
      status: 'supported',
    },
    {
      rule: 'baidu/component-version',
      feature: 'rich-text-input',
      line: 3,
      column: 1,
      status: 'unsupported',
    },
  ])
  file('home.json', '{"usingComponents":{"login":"plugin://ui/login"}}')
  expect(
    analyze({
      ...options,
      targets: { baiduBaseLibrary: '3.860.1' },
    }).findings.map(x => x.status),
  ).toStrictEqual(['supported', 'supported'])
})

it('exposes each documented Baidu method through the host analyzer', () => {
  const { file, outDir } = createProject()
  const methods = Object.keys(data.apis)

  file('app.js', methods.map(name => `swan.${name}()`).join('\n'))
  expect(analyze({ outDir, platform }).findings).toMatchObject(
    Object.entries(data.apis).map(([name, version], i) => ({
      rule: 'baidu/api-version',
      feature: `swan.${name}`,
      line: i + 1,
      column: 6,
      status: 'unknown',
      support: { baiduBaseLibrary: { version } },
    })),
  )
})

it('reads only explicit feature-level minimums in Baidu support notes', () => {
  const library = '\u57fa\u7840\u5e93'
  const supported = '\u5f00\u59cb\u652f\u6301'

  expect(baiduMinimum(`> ${library} 1.12 ${supported},`)).toBe('1.12')
  expect(
    baiduMinimum(`> Tool note\u3002${library} 3.80.2 ${supported}\uff0c`),
  ).toBe('3.80.2')
  expect(
    baiduMinimum(`> ${library} 1.12.0 ${supported} events`),
  ).toBeUndefined()
  expect(baiduMinimum(`> Client 3.2.1 ${supported},`)).toBeUndefined()
  expect(baiduMinimum(`> ${library} 3.2.1 changes behavior`)).toBeUndefined()
})
