import { formats, threshold } from '@mp-doctor/core'
import type { ResolvedConfig, RuleMetadata } from '@mp-doctor/types'

/**
 * Limit object completions to fields accepted by the scanner.
 * @param properties - Named JSON Schema properties.
 * @returns A closed object schema.
 */
function object(properties: Record<string, unknown>) {
  return {
    type: 'object',
    properties,
    additionalProperties: false,
  }
}

/**
 * Offer the rule example, severity and declared option constraints.
 * @param rule - Metadata for the selected platform.
 * @returns A severity schema with an optional fixed-length options tuple.
 */
function setting(rule: RuleMetadata) {
  const level = { enum: ['off', 'info', 'warn', 'error'] }
  const variants: unknown[] = [level]

  if (rule.acceptsOptions) {
    const options = rule.optionSchema
      ? object(
          Object.fromEntries(
            Object.entries(rule.optionSchema).map(
              ([key, { example, descriptionEn: _descriptionEn, ...field }]) => [
                key,
                {
                  ...field,
                  ...(example !== undefined && { examples: [example] }),
                },
              ],
            ),
          ),
        )
      : {}

    variants.push({
      type: 'array',
      items: [level, options],
      minItems: 2,
      maxItems: 2,
    })
  }

  return {
    description: rule.meta.description,
    examples: [rule.example],
    anyOf: variants,
  }
}

/**
 * JSON boolean fields shared by config and report settings.
 */
const flag = { type: 'boolean' }
/**
 * Unrestricted path or text.
 */
const text = { type: 'string' }
/**
 * Limits use positive safe integers.
 */
const positive = {
  type: 'integer',
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
}
/**
 * Display and collection options shared by all adapters.
 */
const reportOptions = object({
  includeReferences: {
    ...flag,
    description: 'Collect the static dependency graph.',
  },
  includeFileSizes: {
    ...flag,
    description: 'Collect file sizes for treemaps and comparisons.',
  },
  includeSupported: flag,
  includeSourceContext: flag,
  origin: { enum: ['application', 'dependency'] },
  includeGuarded: flag,
  includeExisting: flag,
  minSeverity: { enum: ['info', 'warn', 'error'] },
  prompt: object({
    includeSnippet: flag,
    includeSuggestion: flag,
    includeExisting: flag,
    maxFindings: positive,
  }),
})

/**
 * Keep preset and downgrade choices aligned with available rules.
 * @param resolved - Selected adapter registry.
 * @returns Preset and rule properties.
 */
function selections({ presets, ruleMetadata }: ResolvedConfig) {
  const autoDowngrade = {
    anyOf: [
      flag,
      { type: 'array', items: { enum: Object.keys(ruleMetadata) } },
    ],
  }

  return {
    ...filePolicies(Object.keys(ruleMetadata)),
    extends: {
      type: 'array',
      items: {
        anyOf: [
          { enum: Object.keys(presets) },
          {
            ...object({
              rules: { $ref: '#/definitions/rules' },
              autoDowngrade,
            }),
            required: ['rules'],
          },
        ],
      },
    },
    rules: { $ref: '#/definitions/rules' },
    autoDowngrade,
  }
}

/**
 * Describe the serializable project fields for one platform. Executable plugins require a code config.
 * @param resolved - Registry and defaults used by init.
 * @returns Draft 7 JSON Schema for local editor completion.
 */
export function configSchema(resolved: ResolvedConfig) {
  const { adapter, ruleMetadata } = resolved

  const version = { type: 'string', pattern: '^[0-9]+(\\.[0-9]+)*$' }
  const rules = object(
    Object.fromEntries(
      Object.entries(ruleMetadata).map(([id, rule]) => [id, setting(rule)]),
    ),
  )

  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: `MP Doctor · ${adapter.name}`,
    ...object({
      $schema: text,
      root: text,
      outDir: { ...text, default: adapter.defaultOutDir },
      platform: { const: adapter.name },
      targets: object({
        ios: version,
        chrome: version,
        ...(adapter.target !== undefined && { [adapter.target]: version }),
      }),
      browserslist: {
        anyOf: [
          { ...text, minLength: 1 },
          { type: 'array', items: text, minItems: 1 },
        ],
      },
      ...selections(resolved),
      reportOptions,
      exclude: { type: 'array', items: text },
      maxPackageBytes: positive,
      reports: { type: 'array', items: { enum: formats.item.options } },
      reportDir: text,
      failOn: { enum: threshold.options },
      baseline: { ...text, minLength: 1 },
      updateBaseline: flag,
    }),
    ...(adapter.name !== 'mp-weixin' && { required: ['platform'] }),
    definitions: { rules },
  }
}

/**
 * Describe file-level severity maps and per-rule exceptions.
 * @param ids - Registered rule names for this platform.
 * @returns Closed schemas for file policies.
 */
function filePolicies(ids: string[]) {
  const files = {
    type: 'array',
    minItems: 1,
    items: { ...text, pattern: '\\S' },
  }

  return {
    overrides: {
      type: 'array',
      items: {
        ...object({
          files,
          rules: {
            type: 'object',
            minProperties: 1,
            propertyNames: { enum: ids },
            additionalProperties: { enum: ['off', 'info', 'warn', 'error'] },
          },
        }),
        required: ['files', 'rules'],
      },
    },
    ignores: {
      type: 'array',
      items: {
        ...object({
          files,
          rules: {
            type: 'array',
            minItems: 1,
            uniqueItems: true,
            items: { enum: ids },
          },
          reason: { ...text, pattern: '\\S' },
          expires: {
            ...text,
            format: 'date',
            pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$',
          },
        }),
        required: ['files', 'rules'],
      },
    },
  }
}
