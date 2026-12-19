import type { AnalyzerFactory, PluginRuleContext } from '@mp-doctor/types'

/**
 * @deprecated Use PluginRuleContext for the create hook.
 */
export type RuleContext<T = unknown> = PluginRuleContext<T>

/**
 * @deprecated Use AnalyzerFactory for initialization and FileAnalyzer for its result.
 */
export type SharedAnalyzer = AnalyzerFactory
