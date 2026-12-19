import type {
  Preset,
  RuleConfig,
  RuleDefinition,
  RuleMetadata,
} from '@mp-doctor/types'

/**
 * Omit rules that a preset explicitly disables from its list of enabled rules.
 * @param id - Fully qualified rule name after registration.
 * @param presets - All presets available to this query.
 * @returns Names of presets that enable the rule, in registration order.
 */
function membership(id: string, presets: ReadonlyMap<string, Preset>) {
  const selected: string[] = []

  for (const [name, preset] of presets) {
    const value = preset.rules[id]

    if (
      value !== undefined &&
      (typeof value === 'string' ? value : value[0]) !== 'off'
    ) {
      selected.push(name)
    }
  }

  return selected
}

/**
 * Use each field's example when available and fall back to its default value.
 * @param rule - Original rule definition.
 * @returns Second element of the config tuple, omitted for rules without options.
 */
function exampleOptions(rule: RuleDefinition) {
  if (!rule.optionSchema) {
    return rule.defaultOptions
  }

  return Object.fromEntries(
    Object.entries(rule.optionSchema).flatMap(([name, field]) => {
      const value = field.example ?? field.default

      return value === undefined ? [] : [[name, value]]
    }),
  )
}

/**
 * Build query results by registered ID without exposing execution hooks to the CLI or documentation.
 * @param id - Registered rule ID.
 * @param rule - Original rule definition before user overrides.
 * @param presets - Platform, shared, and plugin presets.
 * @returns Rule description, options, examples, and associated presets.
 */
function describe(
  id: string,
  rule: RuleDefinition,
  presets: ReadonlyMap<string, Preset>,
): RuleMetadata {
  const { meta, optionSchema, defaultOptions, validateOptions } = rule
  const defaultSeverity = meta.defaultSeverity ?? 'warn'
  const options = exampleOptions(rule)
  const example: RuleConfig =
    options === undefined ? defaultSeverity : [defaultSeverity, options]

  return {
    id,
    meta: { ...meta, defaultSeverity },
    acceptsOptions:
      defaultOptions !== undefined || validateOptions !== undefined,
    ...(optionSchema === undefined ? {} : { optionSchema }),
    ...(defaultOptions === undefined ? {} : { defaultOptions }),
    example,
    presets: membership(id, presets),
  }
}

/**
 * Use the same platform and plugin registrations for the CLI, Node.js, and documentation.
 * @param definitions - Executable rules indexed by fully qualified ID.
 * @param presets - Platform and plugin presets for this query.
 * @returns Rule metadata indexed by registered name.
 */
export function describeRules(
  definitions: ReadonlyMap<string, RuleDefinition>,
  presets: ReadonlyMap<string, Preset>,
) {
  return Object.fromEntries(
    Array.from(definitions, ([id, rule]) => [id, describe(id, rule, presets)]),
  )
}
