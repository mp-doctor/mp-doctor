import type { RuleId, RuleConfig, RuleDefinition } from './rule'

/**
 * A set of rules that can be embedded in extends or referenced by name.
 */
export interface Preset {
  /**
   * Downgrade guarded or supported matches to info for all or selected rules in this preset.
   * @default false
   */
  autoDowngrade?: boolean | readonly RuleId[]
  /**
   * Override severities and options by fully qualified rule ID.
   */
  rules: Record<string, RuleConfig>
}

/**
 * Plugins register under a user-specified namespace.
 */
export interface RulePlugin {
  /**
   * Package name and version of a publishable plugin.
   */
  meta?: { name: string; version?: string }
  /**
   * Map from short names to rule implementations.
   */
  rules: Record<string, RuleDefinition>
  /**
   * Shared configurations available through the namespace.
   */
  presets?: Record<string, Preset>
}
