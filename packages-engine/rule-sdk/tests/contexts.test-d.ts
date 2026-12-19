import type {
  CustomRuleContext,
  PluginRuleContext,
  RuleDefinition,
  AnalyzerFactory,
  FileAnalyzer,
} from '@mp-doctor/rule-sdk'
import { fileKind } from '@mp-doctor/rule-sdk/runtime'
import { createRuleTester } from '@mp-doctor/rule-sdk/testing'
import type { FileKind, CustomRule, PlatformContext } from '@mp-doctor/types'

declare const custom: CustomRuleContext
declare const plugin: PluginRuleContext<{ marker: string }>
declare const factory: AnalyzerFactory

custom satisfies Parameters<CustomRule['check']>[0]
plugin satisfies Parameters<RuleDefinition<{ marker: string }>['create']>[0]
plugin.options.marker satisfies string
factory satisfies NonNullable<PlatformContext['referenceAnalyzer']>
declare const visitor: ReturnType<AnalyzerFactory>
visitor satisfies FileAnalyzer

// @ts-expect-error Text rules return matches instead of reporting through a plugin hook.
custom satisfies PluginRuleContext
// @ts-expect-error Plugin hooks receive file contents separately.
plugin satisfies CustomRuleContext
// @ts-expect-error A file visitor cannot initialize a scan.
visitor satisfies AnalyzerFactory

declare const testRule: RuleDefinition
createRuleTester().run('example', testRule, { valid: [], invalid: [] })
fileKind('app.js') satisfies FileKind
