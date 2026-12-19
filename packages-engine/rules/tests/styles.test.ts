import { expect, it } from 'vitest'
import { createProject, analyze } from '#testing'

it('distinguishes flex, grid, fallback declarations, prefixes, and custom properties', () => {
  const { outDir, file } = createProject()

  file('card.json', '{"component":true}')
  file(
    'card.wxss',
    `/* color-mix() */
 .a {background:white;background:color-mix(in srgb,white,black);gap:10px;display:flex}
 .b {display:grid;gap:1px;content:"color-mix()";height:100dvh}
 .c {--c:red;--c:color-mix(in srgb,red,blue);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px)}
 @supports(color:color-mix(in srgb,red,blue)){view:has([id]){color:color-mix(in srgb,red,blue)}}
 `,
  )
  const { findings } = analyze({ outDir, targets: { ios: '15' } })

  expect(findings.filter(item => item.rule === 'css/color-mix')).toMatchObject([
    { guarded: true, line: 2 },
    { guarded: false },
    { guarded: true },
  ])
  expect(findings.filter(item => item.rule === 'css/flex-gap')).toHaveLength(1)
  expect(
    findings.filter(item => item.rule === 'wechat/component-selector'),
  ).toHaveLength(2)
  expect(
    findings.find(item => item.rule === 'css/backdrop-filter'),
  ).toMatchObject({ guarded: true, status: 'partial' })
  expect(findings.map(item => item.rule)).toStrictEqual(
    expect.arrayContaining(['css/dvh', 'css/has', 'css/grid']),
  )
})

it('accepts only matching positive @supports guards and excludes negation, disjunction, and unrelated features', () => {
  const { outDir, file } = createProject()

  file(
    'app.css',
    `
@supports (height: 1dvh) { @media screen { .a { height: 100dvh } } }
@supports not (height: 1dvh) { .b { height: 100dvh } }
@supports (height: 1dvh) or (display: grid) { .c { height: 100dvh } }
@supports (display: grid) { .d { height: 100dvh } }`,
  )
  expect(analyze({ outDir }).findings).toMatchObject([
    { rule: 'css/dvh', line: 2, guarded: true, severity: 'info' },
    { rule: 'css/dvh', line: 3, guarded: false, severity: 'warn' },
    { rule: 'css/dvh', line: 4, guarded: false, severity: 'warn' },
    { rule: 'css/dvh', line: 5, guarded: false, severity: 'warn' },
  ])
})

it('detects layers, container queries, nesting, and relative colors and skips selector restrictions in keyframes', () => {
  const { outDir, file } = createProject()

  file('card.json', '{"component":true}')
  file(
    'card.wxss',
    `
@layer layout {
  @container (width > 300px) {
    .card { &:is(.active, .focus) { color: rgb(from red r g b) } }
  }
}
@keyframes fade { from { opacity: 0 } to { opacity: 1 } }`,
  )
  expect(
    analyze({ outDir })
      .findings.map(item => item.rule)
      .toSorted(),
  ).toStrictEqual([
    'css/container',
    'css/is',
    'css/layer',
    'css/nesting',
    'css/relative-color',
  ])
})
