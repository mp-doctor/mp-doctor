import { createPresets } from '@mp-doctor/presets'
import { ruleOptions } from '@mp-doctor/rule-sdk/runtime'
import { defineSharedRule, rules } from '@mp-doctor/rules'
import type {
  MpDoctorOptions,
  PlatformAdapter,
  PlatformRule,
  Preset,
  RuleConfig,
  RuleDefinition,
  RuleId,
  Severity,
  RulePlugin,
} from '@mp-doctor/types'
import * as v from 'valibot'
import { recordOf } from '../../../../internal/validation'
import { customDefinition } from './custom'

/**
 * Validate severity and optional rule options and reject extra tuple elements.
 */
export const level = v.picklist(['off', 'info', 'warn', 'error'])

/**
 * The CLI and untyped configs use the same rule format.
 */
export const ruleSchema = recordOf(
  v.union([level, v.strictTuple([level, v.unknown()])]),
)

/**
 * Each preset and project config can set an automatic downgrade policy for its own rules.
 */
export const autoDowngrade = v.optional(
  v.union([v.boolean(), v.array(v.string())]),
)

/**
 * Presets have the same structure whether referenced directly or by plugin name.
 */
export const presetSchema = v.object({ rules: ruleSchema, autoDowngrade })

/**
 * Platforms and plugins share rule metadata. Platforms can reuse shared analyzers. Plugin registration also checks for create.
 */
export const definitionSchema = v.object({
  meta: v.object({
    name: v.string(),
    description: v.string(),
    category: v.string(),
    suggestion: v.string(),
    suggestionEn: v.optional(v.string()),
    recommended: v.optional(v.boolean()),
    mdn: v.optional(v.string()),
    messages: v.optional(recordOf(v.string())),
    defaultSeverity: v.optional(v.picklist(['error', 'warn', 'info'])),
  }),
  create: v.optional(v.function()),
  validateOptions: v.optional(v.function()),
  shouldReport: v.optional(v.function()),
})

/**
 * Resolved severity, downgrade policy, and options for each rule.
 */
type ResolvedRuleSetting = {
  /**
   * Resolved severity. A value of off excludes the rule.
   */
  level: Severity | 'off'
  /**
   * Whether to downgrade guarded or supported features to info.
   */
  autoDowngrade: boolean
  /**
   * Validated rule options with defaults applied.
   */
  options: unknown
}

/**
 * Validate namespaces and register plugin rules and presets.
 * @param plugins - User-supplied plugins.
 * @param definitions - Rules for the current scan.
 * @param presets - Presets available for reference.
 */
function registerPlugins(
  plugins: Record<string, RulePlugin>,
  definitions: Map<string, RuleDefinition>,
  presets: Map<string, Preset>,
) {
  const namespaces = new Set(
    [...definitions.keys()].map(id => id.split('/')[0]),
  )

  namespaces.add('custom')

  for (const [prefix, plugin] of Object.entries(plugins)) {
    if (namespaces.has(prefix) || !/^[\w.-]+$/.test(prefix)) {
      throw new Error(`Invalid rule namespace ${prefix}`)
    }

    for (const [name, rule] of Object.entries(plugin.rules)) {
      const id = `${prefix}/${name}`

      if (!/^[\w.-]+$/.test(name) || typeof rule.create !== 'function') {
        throw new Error(`Invalid rule definition for ${id}`)
      }

      definitions.set(id, rule)
    }

    for (const [name, preset] of Object.entries(plugin.presets ?? {})) {
      presets.set(`${prefix}/${name}`, preset)
    }
  }
}

/**
 * Distinguish rules with execution hooks from legacy platform rules that declare only metadata.
 * @param rule - Original rule supplied by the adapter.
 * @returns Whether the rule can run directly through the SDK.
 */
function isExecutableRule(rule: PlatformRule): rule is RuleDefinition {
  return typeof rule.create === 'function'
}

/**
 * Convert static platform rule declarations into rules that can subscribe to shared events.
 * @param adapter - Platform for this scan.
 * @returns Execution table containing shared and platform rules.
 */
function platformRules(adapter: PlatformAdapter) {
  const builtin: Record<string, RuleDefinition> = { ...rules }

  for (const [id, rule] of Object.entries(adapter.rules ?? {})) {
    if (!isRuleId(id)) {
      throw new Error(`Invalid rule ID ${id}`)
    }

    // Legacy adapters can declare only metadata and receive platform events under the original rule name.
    builtin[id] = isExecutableRule(rule) ? rule : defineSharedRule(id, rule)
  }

  return builtin
}

/**
 * Generate official presets from shared, platform and custom rules before registering plugins.
 * @param options - Configured plugins and legacy custom rules.
 * @param adapter - Current platform.
 * @returns Rules and presets available for this scan.
 */
function createRuleRegistry(
  options: MpDoctorOptions,
  adapter: PlatformAdapter,
) {
  const builtin = platformRules(adapter)

  if (adapter.host && !Object.hasOwn(builtin, adapter.host.rule)) {
    throw new Error(
      `Platform ${adapter.name} has no registered host rule ${adapter.host.rule}`,
    )
  }

  for (const custom of options.customRules ?? []) {
    const { id } = custom

    if (Object.hasOwn(builtin, id)) {
      throw new Error(`Duplicate rule ${id}`)
    }

    builtin[id] = customDefinition(custom)
  }

  // Plugins opt in through their own presets or explicit user settings.
  const official = createPresets(builtin)
  const definitions = new Map<string, RuleDefinition>(Object.entries(builtin))
  const presets = new Map<string, Preset>(
    Object.entries({ ...official, ...adapter.presets }),
  )

  registerPlugins(options.plugins ?? {}, definitions, presets)

  return {
    definitions,
    presets,
  }
}

/**
 * Restrict automatic downgrades to rules present in the current config.
 * @param config - Rules configured at this level.
 * @param policy - Automatic downgrade policy for this level.
 * @returns Set of rule IDs subject to automatic downgrades.
 */
function downgradeRules(
  config: Record<string, RuleConfig>,
  policy: Preset['autoDowngrade'],
) {
  if (typeof policy === 'boolean') {
    return new Set(policy ? Object.keys(config) : [])
  }

  const selected = new Set(policy)

  for (const id of selected) {
    if (!Object.hasOwn(config, id)) {
      throw new Error(
        `autoDowngrade references ${id}, which is missing from the current rules`,
      )
    }
  }

  return selected
}

/**
 * Merge presets and user rules. Preserve options from earlier presets when only the severity changes.
 * @param options - Configured rule selection.
 * @param adapter - Current platform.
 * @returns Validated rule index, presets, and resolved options.
 */
export function resolveRules(
  options: MpDoctorOptions,
  adapter: PlatformAdapter,
) {
  const { definitions, presets } = createRuleRegistry(options, adapter)
  const settings = new Map<RuleId, ResolvedRuleSetting>()

  function apply(
    config: Record<string, RuleConfig>,
    policy: Preset['autoDowngrade'],
  ) {
    v.parse(ruleSchema, config)
    const selected = downgradeRules(config, policy)

    for (const [name, choice] of Object.entries(config)) {
      const { id, rule } = registeredRule(name, definitions)
      const [severity, params] =
        typeof choice === 'string'
          ? ([choice, settings.get(id)?.options] as const)
          : choice

      try {
        settings.set(id, {
          level: severity,
          autoDowngrade: selected.has(id),
          options: ruleOptions(rule, params),
        })
      } catch (cause) {
        throw new Error(`Invalid options for rule ${id}: ${String(cause)}`, {
          cause,
        })
      }
    }
  }

  for (const item of options.extends ?? ['recommended']) {
    const preset = typeof item === 'string' ? presets.get(item) : item

    if (!preset) {
      throw new Error(`Unknown preset ${JSON.stringify(item)}`)
    }

    apply(preset.rules, preset.autoDowngrade)
  }

  apply(options.rules ?? {}, options.autoDowngrade)

  for (const entry of options.ignores ?? []) {
    for (const id of entry.rules) {
      registeredRule(id, definitions)
    }
  }

  const execution = fileRules(definitions, settings, options.overrides)
  const active = enabledRules(definitions, execution)

  return {
    definitions,
    presets,
    settings,
    execution,
    active,
  }
}

/**
 * Built-in and extension rules both use namespaces.
 * @param id - Fully qualified rule name.
 * @returns Whether the name is a valid diagnostic ID.
 */
function isRuleId(id: string): id is RuleId {
  return /^[\w.-]+\/[\w.-]+$/.test(id)
}

/**
 * Validate rule IDs even when a selector matches no artifacts.
 * @param id - User-supplied rule name.
 * @param definitions - Registry for the selected platform.
 * @returns The validated identifier and its definition.
 */
function registeredRule(id: string, definitions: Map<string, RuleDefinition>) {
  const rule = definitions.get(id)

  if (!rule || !isRuleId(id)) {
    throw new Error(`Unknown rule ${id}`)
  }

  return {
    id,
    rule,
  }
}

/**
 * Run the union of enabled rules once. Keep global settings intact for print-config
 * and for diagnostics outside the scope of an override.
 * @param definitions - Platform and plugin registry.
 * @param settings - Effective global rule settings.
 * @param overrides - Validated file selectors.
 * @returns Rules needed by any artifact.
 */
function fileRules(
  definitions: Map<string, RuleDefinition>,
  settings: Map<RuleId, ResolvedRuleSetting>,
  overrides: MpDoctorOptions['overrides'],
) {
  if (!overrides) {
    return settings
  }

  const execution = new Map(settings)

  for (const entry of overrides) {
    for (const [name, value] of Object.entries(entry.rules)) {
      const { id, rule } = registeredRule(name, definitions)
      const current = execution.get(id)

      if (value && value !== 'off' && (!current || current.level === 'off')) {
        execution.set(id, {
          level: value,
          autoDowngrade: false,
          options: current ? current.options : ruleOptions(rule),
        })
      }
    }
  }

  return execution
}

/**
 * Exclude unselected and disabled rules.
 * @param definitions - All rule definitions.
 * @param settings - Merged settings.
 * @returns Rules enabled for this scan.
 */
function enabledRules(
  definitions: Map<string, RuleDefinition>,
  settings: Map<RuleId, ResolvedRuleSetting>,
) {
  const active = new Map<
    RuleId,
    { rule: RuleDefinition; setting: ResolvedRuleSetting & { level: Severity } }
  >()

  for (const [id, rule] of definitions) {
    if (!isRuleId(id)) {
      throw new Error(`Invalid rule ID ${id}`)
    }

    const setting = settings.get(id)

    if (setting && setting.level !== 'off') {
      active.set(id, { rule, setting: { ...setting, level: setting.level } })
    }
  }

  return active
}
