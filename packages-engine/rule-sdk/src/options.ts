import type {
  InferRuleOptions,
  RuleOption,
  RuleOptionSchema,
} from '@mp-doctor/types'
import * as v from 'valibot'

/**
 * The minimum string length must be a nonnegative safe integer.
 */
const lengthSchema = v.pipe(v.number(), v.safeInteger(), v.minValue(0))

/**
 * Numeric bounds have the same precision constraints as option values.
 * @param field - Number or integer field.
 * @returns A validator with inclusive bounds, or undefined if the bounds are invalid or the range is empty.
 */
function numberSchema(
  field: Extract<RuleOption, { type: 'integer' | 'number' }>,
) {
  const number = v.pipe(
    v.number(),
    field.type === 'integer' ? v.safeInteger() : v.finite(),
  )
  const bound = v.optional(number)
  const { minimum = -Infinity, maximum = Infinity } = field

  if (
    !v.is(bound, field.minimum) ||
    !v.is(bound, field.maximum) ||
    minimum > maximum
  ) {
    return undefined
  }

  return v.pipe(number, v.minValue(minimum), v.maxValue(maximum))
}

/**
 * Build a validator for the scalar type. Check the range at declaration time even without a default or example.
 * @param field - Field and constraints declared by the rule author.
 * @returns A validator shared by defaults, examples, and configuration, or undefined for an invalid declaration.
 */
function fieldSchema(field: RuleOption) {
  switch (field.type) {
    case 'boolean':
      return v.boolean()
    case 'string': {
      const { minLength = 0 } = field

      return v.is(lengthSchema, minLength)
        ? v.pipe(v.string(), v.minLength(minLength))
        : undefined
    }
    case 'integer':
    case 'number':
      return numberSchema(field)
    default:
      return undefined
  }
}

/**
 * Generate rule defaults and a validator from one schema. Examples are used only for queries and documentation.
 * @template S - Field declarations indexed by option name.
 * @param optionSchema - Field types, ranges, defaults, and examples.
 * @returns Option definitions ready to spread into defineRule or defineSharedRule.
 * @example
 * ```typescript
 * import { defineRuleOptions } from '@mp-doctor/rule-sdk'
 * const options = defineRuleOptions({
 *   limit: { type: 'integer', minimum: 1, default: 10, description: 'Maximum count' },
 * })
 * console.log(options.defaultOptions.limit) // 10
 * ```
 */
export function defineRuleOptions<const S extends RuleOptionSchema>(
  optionSchema: S,
) {
  const entries = Object.entries(optionSchema)
  const defaultOptions: unknown = Object.fromEntries(
    entries.flatMap(([key, field]) =>
      field.default === undefined ? [] : [[key, field.default]],
    ),
  )

  const fields = Object.fromEntries(
    entries.map(([key, field]) => {
      const schema = fieldSchema(field)

      if (!schema) {
        throw new Error(`Invalid declaration for rule option ${key}`)
      }

      if (field.example !== undefined && !v.is(schema, field.example)) {
        throw new Error(`Invalid example for rule option ${key}`)
      }

      // After merging defaults, fields with defaults are required. Other fields may be omitted but cannot explicitly be undefined.
      return [
        key,
        field.default === undefined ? v.exactOptional(schema) : schema,
      ] as const
    }),
  )
  const schema = v.strictObject(fields)

  function validateOptions(value: unknown): value is InferRuleOptions<S> {
    // Pass only the options object's own enumerable fields because strictObject also reads inherited properties.
    return (
      typeof value === 'object' &&
      value !== null &&
      !Array.isArray(value) &&
      v.is(schema, { __proto__: null, ...value })
    )
  }

  if (!validateOptions(defaultOptions)) {
    throw new Error('Invalid default rule options')
  }

  return {
    optionSchema,
    defaultOptions,
    validateOptions,
  }
}
