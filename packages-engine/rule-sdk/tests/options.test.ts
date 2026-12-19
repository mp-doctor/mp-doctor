import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'
import { createRuleTester } from '@mp-doctor/rule-sdk/testing'
import { expect, it } from 'vitest'
import { core, wechat } from '#testing'

const marker = defineRule({
  meta: {
    name: 'marker',
    category: 'quality',
    description: 'Marker',
    suggestion: 'Remove the marker.',
  },
  ...defineRuleOptions({
    text: {
      type: 'string',
      description: 'Marker name',
      minLength: 1,
      default: 'DEBUG',
      example: 'TODO',
    },
    enabled: {
      type: 'boolean',
      description: 'Enable checks',
      default: true,
      example: false,
    },
    ratio: { type: 'number', description: 'Ratio', minimum: 0, maximum: 1 },
  }),
  create({ options, report }) {
    return {
      script({ code }) {
        const offset = code.indexOf(options.text)

        if (options.enabled && offset >= 0) {
          report({ offset })
        }
      },
    }
  },
})

const plugins = {
  team: {
    rules: { marker },
    presets: {
      active: { rules: { 'team/marker': 'warn' } },
      disabled: { rules: { 'team/marker': ['off', {}] } },
    },
  },
} as const

it('returns registered names, defaults, and examples without user overrides or presets that disable the rule', () => {
  const { config, ruleMetadata } = core.resolveConfig(wechat, {
    plugins,
    rules: { 'team/marker': ['error', { ratio: 0.5 }] },
  })

  expect(config.rules['team/marker']).toStrictEqual([
    'error',
    { text: 'DEBUG', enabled: true, ratio: 0.5 },
  ])
  expect(ruleMetadata['team/marker']).toMatchObject({
    id: 'team/marker',
    acceptsOptions: true,
    meta: { defaultSeverity: 'warn' },
    defaultOptions: { text: 'DEBUG', enabled: true },
    example: ['warn', { text: 'TODO', enabled: false }],
    presets: ['team/active'],
    optionSchema: { ratio: { type: 'number', minimum: 0, maximum: 1 } },
  })
})

it.each([
  { text: '' },
  { enabled: 0 },
  { ratio: NaN },
  { ratio: -1 },
  { ratio: 1.1 },
  { extra: true },
])('rejects invalid options %j in configs and rule tests', options => {
  expect(() =>
    core.resolveConfig(wechat, {
      plugins,
      rules: { 'team/marker': ['warn', options] },
    }),
  ).toThrow('team/marker')
  expect(() =>
    createRuleTester().run('marker', marker, {
      valid: [{ filename: 'a.js', code: '', options }],
      invalid: [],
    }),
  ).toThrow('Invalid rule options')
})

it('validates defaults, examples, and integer bounds at declaration time', () => {
  const bytes = {
    type: 'integer',
    description: 'Byte count',
    minimum: 1,
  } as const

  expect(() => defineRuleOptions({ bytes: { ...bytes, default: 0 } })).toThrow(
    'Invalid default rule options',
  )
  expect(() =>
    defineRuleOptions({ bytes: { ...bytes, example: 1.5 } }),
  ).toThrow('Invalid example')
  expect(() => defineRuleOptions({ bytes: { ...bytes, maximum: 0 } })).toThrow(
    'Invalid declaration',
  )
  expect(
    defineRuleOptions({ bytes }).validateOptions({
      bytes: Number.MAX_SAFE_INTEGER + 1,
    }),
  ).toBe(false)
})

it('checks own fields after merging and rejects explicit undefined for optional fields', () => {
  const { defaultOptions, validateOptions } = defineRuleOptions({
    enabled: { type: 'boolean', description: 'Enable checks', default: false },
    label: { type: 'string', description: 'Label', minLength: 2 },
  })

  expect(defaultOptions).toStrictEqual({ enabled: false })
  expect(validateOptions(defaultOptions)).toBe(true)
  expect(validateOptions({ enabled: true, label: 'ab' })).toBe(true)
  expect(validateOptions({ enabled: true, label: 'a' })).toBe(false)
  expect(validateOptions({ enabled: true, label: undefined })).toBe(false)
  expect(validateOptions({})).toBe(false)
  expect(validateOptions(Object.create(defaultOptions))).toBe(false)
})

it('rejects arrays, non-objects, and unknown fields even when all fields are optional', () => {
  const { validateOptions } = defineRuleOptions({
    ratio: { type: 'number', description: 'Ratio' },
  })

  expect(validateOptions({})).toBe(true)
  expect(validateOptions({ ratio: 0.5 })).toBe(true)

  for (const value of [[], null, true, { extra: 0 }, { ratio: Infinity }]) {
    expect(validateOptions(value)).toBe(false)
  }
})

it('includes both numeric bounds and accepts only safe integers for integer options', () => {
  const { validateOptions } = defineRuleOptions({
    ratio: {
      type: 'number',
      description: 'Ratio',
      minimum: -0.5,
      maximum: 0.5,
    },
    count: { type: 'integer', description: 'Count', minimum: 0, maximum: 2 },
  })

  expect(validateOptions({ ratio: -0.5, count: 0 })).toBe(true)
  expect(validateOptions({ ratio: 0.5, count: 2 })).toBe(true)
  expect(validateOptions({ count: 1.5 })).toBe(false)
  expect(validateOptions({ count: 3 })).toBe(false)
})

it('validates field constraints even without defaults or examples', () => {
  for (const field of [
    { type: 'integer', minimum: 0.5 },
    { type: 'integer', maximum: Number.MAX_SAFE_INTEGER + 1 },
    { type: 'number', minimum: -Infinity },
    { type: 'number', maximum: NaN },
    { type: 'string', minLength: -1 },
    { type: 'string', minLength: 1.5 },
  ] as const) {
    expect(() =>
      defineRuleOptions({ value: { ...field, description: 'Option' } }),
    ).toThrow('Invalid declaration for rule option value')
  }
})
