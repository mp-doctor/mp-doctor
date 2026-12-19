import type { Preset, RuleDefinition, RulePlugin } from '@mp-doctor/types'

/**
 * Preserve the presence of a validator so rules without defaults can let the validator determine valid input.
 */
type ValidatedRule<T> = RuleDefinition<T> & {
  /**
   * Check merged options before initializing this rule.
   */
  validateOptions: (value: unknown) => boolean
}

/**
 * Infer hook option types from defaults. Keep the type unknown with only a validator and accept only a severity when no options are declared.
 * @template T - Complete rule options passed to hooks.
 * @param rule - Rule metadata, options, and lifecycle hooks.
 * @returns The original rule definition.
 * @example
 * ```typescript
 * import { defineRule } from '@mp-doctor/rule-sdk'
 * const rule = defineRule({
 *   meta: { name: 'empty', description: 'Empty file', category: 'quality', suggestion: 'Remove the empty file.' },
 *   create(ctx) {
 *     return { file(f) { if (f.size === 0) ctx.report({ offset: 0 }) } }
 *   },
 * })
 * ```
 */
export function defineRule<T = unknown>(
  rule: ValidatedRule<T>,
): ValidatedRule<T>
export function defineRule<T = undefined>(
  rule: RuleDefinition<T>,
): RuleDefinition<T>
export function defineRule<T>(rule: RuleDefinition<T>) {
  return rule
}

/**
 * Preserve the plugin's rule and preset names.
 * @param plugin - Plugin for publication or local use.
 * @returns The original plugin.
 * @example
 * ```typescript
 * import { definePlugin } from '@mp-doctor/rule-sdk'
 * const local = definePlugin({ rules: {} })
 * ```
 */
export function definePlugin<T extends RulePlugin>(plugin: T) {
  return plugin
}

/**
 * Check the types of a shared configuration.
 * @param preset - Preset configured with fully qualified rule IDs.
 * @returns The original preset.
 * @example
 * ```typescript
 * import { definePreset } from '@mp-doctor/rule-sdk'
 * const preset = definePreset({ rules: { 'js/no-intl': 'error' } })
 * ```
 */
export function definePreset<T extends Preset>(preset: T) {
  return preset
}
