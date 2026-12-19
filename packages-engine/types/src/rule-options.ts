import type { Severity } from './diagnostics'
import type { RuleConfig, RuleMeta, PlatformRule } from './rule'

/**
 * Supported scalar rule options and their corresponding TypeScript value types.
 */
type Values = {
  boolean: boolean
  integer: number
  number: number
  string: string
}

/**
 * Defaults and examples must match the declared field type. Integers must be within the safe integer range.
 */
export type RuleOption = {
  [K in keyof Values]: {
    /**
     * Field type shared by runtime validation and editor suggestions.
     */
    type: K
    /**
     * Purpose and units of the option.
     */
    description: string
    /**
     * Optional translation supplied by older plugins. Built-in options use description.
     */
    descriptionEn?: string
    /**
     * Omit the field from rule input when unset.
     */
    default?: Values[K]
    /**
     * Configuration example. Falls back to the default value when omitted.
     */
    example?: Values[K]
  } & (K extends 'number' | 'integer'
    ? { minimum?: number; maximum?: number }
    : K extends 'string'
      ? { minLength?: number }
      : object)
}[keyof Values]

/**
 * Field declarations keyed by option name. Unknown fields trigger an error before scanning.
 */
export type RuleOptionSchema = Record<string, RuleOption>

/**
 * After merging, fields with defaults are always present and all other fields are optional.
 */
export type InferRuleOptions<S extends RuleOptionSchema> = {
  -readonly [
    K in keyof S as S[K] extends { default: unknown } ? K : never
  ]: Values[S[K]['type']]
} & {
  -readonly [
    K in keyof S as S[K] extends { default: unknown } ? never : K
  ]?: Values[S[K]['type']]
}

/**
 * Merge object options only at the top level. Replace arrays and scalars in full, preserving their types.
 */
type Overrides<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? Partial<T>
    : T

/**
 * Infer user configuration from executable rules or platform declarations. Rules without options accept only a severity.
 */
export type RuleConfigFor<R> =
  R extends PlatformRule<infer T>
    ? [T] extends [undefined]
      ? Severity | 'off'
      : RuleConfig<Overrides<T>>
    : never

/**
 * Derive configuration keys and accepted options for each rule from the rule table.
 */
export type RuleSettings<R> = {
  [K in keyof R]?: RuleConfigFor<R[K]>
}

/**
 * Rule information shared by the CLI and documentation, excluding execution hooks and project overrides.
 */
export interface RuleMetadata {
  /**
   * Fully qualified registered ID including the plugin namespace.
   */
  id: string
  /**
   * Rule description with the default severity filled in.
   */
  meta: RuleMeta & { defaultSeverity: Severity }
  /**
   * True if the rule accepts options, including legacy rules that declare only a validator.
   */
  acceptsOptions: boolean
  /**
   * Options and constraints declared by the rule author.
   */
  optionSchema?: RuleOptionSchema
  /**
   * Original defaults before applying the project configuration.
   */
  defaultOptions?: unknown
  /**
   * Severity or severity and options tuple ready for use in rules.
   */
  example: RuleConfig
  /**
   * Names of presets that enable this rule.
   */
  presets: string[]
}
