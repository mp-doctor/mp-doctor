import { expect, it } from 'vitest'
import { analyze, createProject } from '#testing'
import { buttonVersions, qqVersions } from '../../../scripts/qq'
import data from '../src/data/qq.json'

const platform = 'mp-qq'

it('checks minimum QQ versions for calls, tags and open-type actions at their source locations', () => {
  const { file, outDir } = createProject()

  file(
    'app.js',
    'qq.chooseImage({})\nqq.getPerformance()\nqq.compressImage({})',
  )
  file(
    'home.qml',
    '<map/>\n  <button open-type="sendShareInfoToGroup"/>\n<video/>',
  )
  const options = { outDir, platform, targets: { qqBaseLibrary: '1.9.0' } }

  expect(analyze(options).findings).toMatchObject([
    {
      rule: 'qq/api-version',
      feature: 'qq.getPerformance',
      line: 2,
      column: 4,
      status: 'unsupported',
      support: { qqBaseLibrary: { version: '1.48.0' } },
    },
    {
      rule: 'qq/component-version',
      feature: 'map',
      line: 1,
      column: 1,
      status: 'supported',
    },
    {
      rule: 'qq/component-version',
      feature: 'button.open-type.sendShareInfoToGroup',
      line: 2,
      column: 3,
      status: 'unsupported',
    },
  ])
  expect(
    analyze({ ...options, targets: { qqBaseLibrary: '1.73.1' } }).findings.map(
      x => x.status,
    ),
  ).toStrictEqual(['supported', 'supported', 'supported'])
})

it('exposes each documented QQ method through the host analyzer', () => {
  const { file, outDir } = createProject()
  const methods = Object.keys(data.apis)

  file('app.js', methods.map(name => `qq.${name}()`).join('\n'))
  expect(analyze({ outDir, platform }).findings).toMatchObject(
    Object.entries(data.apis).map(([name, version], i) => ({
      rule: 'qq/api-version',
      feature: `qq.${name}`,
      line: i + 1,
      column: 4,
      status: 'unknown',
      support: { qqBaseLibrary: { version } },
    })),
  )
})

it('isolates QQ introductions from parameter tables, deprecations and platform-specific notes', () => {
  const library = '\u57fa\u7840\u5e93'
  const supported = '\u5f00\u59cb\u652f\u6301'
  const html = `<h2>qq.first()</h2><blockquote>${library} 1.14.0 ${supported}</blockquote>
 <h3>qq.second()</h3><table><tr><td>${library} 2.0.0 ${supported}</td></tr></table>
 <h2>qq.third</h2><p>Android ${library} 2.1.0 ${supported}</p>
 <h2>qq.old</h2><p>${library} 1.55.0 deprecated</p>
 <h2>qq.other</h2><p>${library}\u6700\u4f4e\u7248\u672c<code>1.58.0</code></p>`

  expect(Object.fromEntries(qqVersions(html, 'api'))).toStrictEqual({
    first: '1.14.0',
    other: '1.58.0',
  })
  expect(
    Object.fromEntries(
      buttonVersions(
        `<table><tr><td>feedback</td><td>Feedback</td><td>${library}1.2.0${supported}</td></tr></table>`,
      ),
    ),
  ).toStrictEqual({ 'button.open-type.feedback': '1.2.0' })
  expect(() =>
    qqVersions(
      `${html}<h2>qq.first</h2><p>${library} 1.15.0 ${supported}</p>`,
      'api',
    ),
  ).toThrow('Conflicting versions')
})
