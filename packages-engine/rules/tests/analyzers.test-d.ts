import type {
  AnalyzerFactory,
  DependencyHandler,
  FileAnalyzer,
  MatchEmitter,
  PluginRuleContext,
  RuleReportHandler,
} from '@mp-doctor/rule-sdk'
import { createAnalyzer } from '@mp-doctor/rules'
import { type javascript, requiredModules } from '@mp-doctor/rules/analyzers'
import type { ExportLookup, ScriptContext } from '@mp-doctor/rules/analyzers'

declare const lookup: ExportLookup
declare const plugin: PluginRuleContext<number>
declare const visit: FileAnalyzer
declare const emit: MatchEmitter
declare const link: DependencyHandler
declare const file: Parameters<FileAnalyzer>[0]

createAnalyzer satisfies AnalyzerFactory
plugin.report satisfies RuleReportHandler
visit(file, emit, link)

const context: ScriptContext = {
  needed: requiredModules({ ios: '15' }),
  host: undefined,
  hasExport: lookup,
}

context satisfies Parameters<typeof javascript>[3]
