import assert from 'node:assert/strict'
import type { RuleMetadata } from 'mp-doctor'
import { platforms, resolveConfig } from 'mp-doctor'
import { expect, it } from 'vitest'
import { createProject } from '#testing'
import { rulePages } from '../../../docs/.vitepress/rules'

it('returns the same rule metadata for CLI list and detail queries as the Node.js API', () => {
  const { cli } = createProject()
  const { ruleMetadata, rules } = resolveConfig()
  const list = cli('rules')
  const single = cli('rules', 'wechat/package-size')

  expect(list.status).toBe(0)
  expect(single.status).toBe(0)
  expect(list.stdout).not.toMatch(/\p{Script=Han}/u)
  expect(JSON.parse(list.stdout)).toStrictEqual(ruleMetadata)
  expect(JSON.parse(single.stdout)).toStrictEqual(
    ruleMetadata['wechat/package-size'],
  )
  expect(Object.keys(ruleMetadata)).toStrictEqual(Object.keys(rules))
  expect(ruleMetadata['wechat/package-size']).toMatchObject({
    acceptsOptions: true,
    defaultOptions: {},
    optionSchema: { maxBytes: { type: 'integer', minimum: 1 } },
    example: ['error', { maxBytes: 2097152 }],
  })
  expect(ruleMetadata['js/no-intl']).toMatchObject({
    acceptsOptions: false,
    example: 'warn',
  })
})

it('validates registry examples shared by the English and Chinese rule pages', () => {
  const allRules = new Map<string, RuleMetadata>()

  for (const { name: platform } of platforms) {
    const { ruleMetadata: metadata } = resolveConfig({ platform })

    for (const rule of Object.values(metadata)) {
      allRules.set(rule.id, rule)
    }

    const examples = Object.fromEntries(
      Object.values(metadata).map(({ id, example }) => [id, example]),
    )

    expect(
      resolveConfig({ platform, extends: [], rules: examples }).config.rules,
    ).toStrictEqual(examples)
  }

  for (const zh of [true, false]) {
    const pages = new Map(
      rulePages(zh).map(({ params, content }) => [params.id, content]),
    )

    expect(pages.size).toBe(allRules.size + 1)

    for (const { id, example, meta, optionSchema = {} } of allRules.values()) {
      const page = pages.get(id)

      assert(page !== undefined, `Missing rule page for ${id}`)
      expect(meta.suggestion).toBeTruthy()
      expect(page).toContain(`'${id}': ${JSON.stringify(example)}`)
      expect(page.includes(meta.suggestion)).toBe(!zh)
      expect(/\p{Script=Han}/u.test(page)).toBe(zh)

      for (const field of Object.values(optionSchema)) {
        expect(page.includes(field.description)).toBe(!zh)
      }
    }

    expect(pages.get('alipay/package-size')).toContain("platform: 'mp-alipay'")
    expect(pages.get('douyin/package-size')).toContain("platform: 'mp-toutiao'")
    expect(pages.get('wechat/package-size')).toContain(
      '| `maxBytes` | integer ≥ 1 | — |',
    )
    expect(pages.get('mp/asset-size')).toContain(
      '| `maxBytes` | integer ≥ 1 | `512000` |',
    )
    expect(pages.get('wechat/api-version')).toContain(
      '| `ignoreGuarded` | boolean | `false` |',
    )
  }
})
