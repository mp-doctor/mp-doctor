import type { platforms } from '@mp-doctor/platforms'
import type { rules as common } from '@mp-doctor/rules'
import type {
  CustomRuleId,
  FileOverride,
  FileIgnore,
  MpDoctorOptions,
  PlatformAdapter,
  RuleConfig,
  RuleConfigFor,
  RuleId,
  RulePlugin,
  RuleSettings,
  Severity,
  Targets,
} from '@mp-doctor/types'

/**
 * Keep platform IDs, target keys and rule options tied to the built-in registry.
 */
type Builtin = (typeof platforms)[number]

/**
 * The project config defines plugin namespaces. Each plugin supplies its own rule names.
 */
type Plugins = Record<string, RulePlugin>

/**
 * Pair each namespace with its plugin's short rule names to keep option types specific to each plugin.
 */
type PluginRuleId<P extends Plugins> = {
  [N in keyof P & string]: `${N}/${keyof P[N]['rules'] & string}`
}[keyof P & string]

/**
 * Look up plugin rules by full ID. With no plugins registered, the intersection adds no rule keys.
 */
type PluginSettings<P extends Plugins> = [P] extends [never]
  ? unknown
  : string extends keyof P
    ? Record<RuleId, RuleConfig>
    : {
        [Id in PluginRuleId<P>]?: Id extends `${infer N}/${infer K}`
          ? RuleConfigFor<P[N]['rules'][K]>
          : never
      }

/**
 * Filter rules by platform name and allow variables for names and adapters.
 */
type PlatformSettings<A, Name extends string> = A extends PlatformAdapter
  ? Name extends A['name']
    ? string extends keyof NonNullable<A['rules']>
      ? Record<RuleId, RuleConfig>
      : RuleSettings<NonNullable<A['rules']>>
    : never
  : never

/**
 * Default to WeChat. Infer rule names only from the registry so typos in the config cannot extend it.
 */
type Settings<
  P extends Plugins,
  A extends readonly PlatformAdapter[],
  Name extends string,
> = RuleSettings<typeof common> &
  (Name extends Builtin['name']
    ? PlatformSettings<Builtin, Name>
    : PlatformSettings<A[number], Name>) &
  PluginSettings<P> &
  Record<CustomRuleId, Severity | 'off'>

/**
 * Built-in base library keys and preset namespaces use the same platform prefix.
 * @template Name - Selected adapter name.
 */
type PlatformPreset<Name extends string> = Extract<
  Builtin,
  { name: Name }
>['target'] extends `${infer Namespace}BaseLibrary`
  ? `${Namespace}/${'recommended' | 'strict'}`
  : never

/**
 * Suggest registered presets while retaining support for dynamically named presets.
 * @template P - Project plugin namespaces.
 * @template Name - Selected platform.
 */
type PresetName<P extends Plugins, Name extends string> =
  | 'recommended'
  | 'strict'
  | 'compatibility'
  | 'performance'
  | 'quality'
  | 'production'
  | 'size'
  | 'legacy'
  | 'all'
  | PlatformPreset<Name>
  | ([P] extends [never]
      ? never
      : {
          [
            N in keyof P & string
          ]: `${N}/${keyof NonNullable<P[N]['presets']> & string}`
        }[keyof P & string])
  | (string & Record<never, never>)

/**
 * Use for project configs with known types. The core package validates dynamically loaded data at runtime.
 * @template P - Plugins registered by the project.
 * @template A - Optional list of additional platforms.
 * @template Name - Currently enabled platform.
 */
export type ProjectConfig<
  P extends Plugins = never,
  A extends readonly PlatformAdapter[] = [],
  Name extends string = 'mp-weixin',
> = Omit<
  MpDoctorOptions,
  | 'plugins'
  | 'platforms'
  | 'platform'
  | 'rules'
  | 'overrides'
  | 'ignores'
  | 'extends'
  | 'targets'
> & {
  /**
   * Register plugins by namespace. Direct users of ProjectConfig can also supply a valid plugin registry.
   */
  plugins?: [P] extends [never] ? Plugins : P
  /**
   * Additional platforms and their rule implementations.
   */
  platforms?: A
  /**
   * Platform name used for rule inference.
   */
  platform?: Name
  /**
   * Browser targets plus the base library key of the selected built-in platform.
   */
  targets?: NoInfer<
    Name extends Builtin['name']
      ? Pick<
          Targets,
          'ios' | 'chrome' | Extract<Builtin, { name: Name }>['target']
        >
      : Targets
  >
  /**
   * Inline presets and project overrides use the same rule table.
   */
  extends?: (
    | PresetName<P, Name>
    | {
        rules: NoInfer<Settings<P, A, Name>>
        autoDowngrade?: NonNullable<MpDoctorOptions['autoDowngrade']>
      }
  )[]
  /**
   * Each rule accepts a severity. Rules with options also accept a two-element tuple.
   */
  rules?: NoInfer<Settings<P, A, Name>>
  /**
   * File-specific levels for registered rules.
   */
  overrides?: FileOverride<NoInfer<keyof Settings<P, A, Name> & RuleId>>[]
  /**
   * Temporary exceptions for registered rules.
   */
  ignores?: FileIgnore<
    NoInfer<[P] extends [never] ? RuleId : keyof Settings<P, A, Name> & RuleId>
  >[]
}

/**
 * Infer ignore IDs when authoring a config, even when no plugins are registered.
 * A standalone ProjectConfig can also hold a previously inferred plugin config.
 */
export type DefinedConfig<
  P extends Plugins,
  A extends readonly PlatformAdapter[],
  Name extends string,
> = ProjectConfig<P, A, Name> & {
  /**
   * Limit suppressions to rules available in this configuration.
   */
  ignores?: FileIgnore<NoInfer<keyof Settings<P, A, Name> & RuleId>>[]
}
