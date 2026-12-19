import type {
  MatchEmitter,
  ReferenceGraph,
  RuleDefinition,
  RuleFile,
  RuleHooks,
  RuleId,
  RulePackage,
  RuleReport,
  Targets,
} from '@mp-doctor/types'
import { fileKinds } from './files'
import { createRuleReporter } from './reporting'
import { syncResult } from './sync'

/**
 * Bind the reporting location for each rule and isolate state across scans.
 * @param id - Namespaced rule ID.
 * @param rule - Rule definition.
 * @param context - Current platform, target versions, and validated options.
 * @param project - Project-level collector.
 * @returns Hooks for a single scan.
 * @example
 * ```typescript
 * import { createRunner } from '@mp-doctor/rule-sdk/runtime'
 * import { rules } from '@mp-doctor/platform-wechat'
 * const runner = createRunner('wechat/no-local-webp', rules['wechat/no-local-webp'], { platform: 'mp-weixin', targets: {}, options: undefined }, console.log)
 * runner.start()
 * runner.visit({ filename: 'a.webp', kind: 'asset', code: '', size: 120, package: '' }, console.log)
 * runner.end()
 * ```
 */
export function createRunner(
  id: RuleId,
  rule: RuleDefinition,
  context: { platform: string; targets: Targets; options: unknown },
  project: MatchEmitter,
) {
  if (typeof rule.create !== 'function') {
    throw new Error(`Rule ${id} is missing its create method`)
  }

  const reporter = createRuleReporter(id, rule, context.options)
  const { report, invoke } = reporter
  const hooks = syncResult(
    rule.create({ ...context, report }),
    `Rule ${id} create`,
  )
  const visitKinds = fileKinds.filter(kind => hooks.file ?? hooks[kind])
  const listeners = Object.entries(hooks.matches ?? {}).map(
    ([source, handler]) => ({
      source,
      /**
       * Direct reports use only the match and never expose the file to a callback.
       */
      observesFile: handler !== report,
      /**
       * Conditional reports are safe only for direct forwarding without a custom filter.
       */
      passthrough: handler === report && rule.shouldReport === undefined,
      handle(match: RuleReport, emit: MatchEmitter, file?: RuleFile) {
        invoke(source, () => handler(match, file), emit, file)
      },
    }),
  )

  return {
    analyzer: hooks.analyzer,
    ...analysisHooks(hooks, reporter, project),
    listeners,
    beforeFile: hooks.beforeFile
      ? (file: RuleFile, emit: MatchEmitter) =>
          invoke('beforeFile', () => hooks.beforeFile?.(file), emit, file)
      : undefined,
    visitPackage: hooks.package
      ? (pkg: RulePackage, emit: MatchEmitter) =>
          invoke('package', () => hooks.package?.(pkg), emit)
      : undefined,
    /**
     * File types visited by the file hook or a type-specific hook.
     */
    visitKinds,
    visitsFiles: visitKinds.length > 0,
    start() {
      if (hooks.start) {
        invoke('start', hooks.start, project)
      }
    },
    end() {
      if (hooks.end) {
        invoke('end', hooks.end, project)
      }
    },
    visit(file: RuleFile, emit: MatchEmitter) {
      if (hooks.file) {
        invoke('file', () => hooks.file?.(file), emit, file)
      }

      if (hooks[file.kind]) {
        invoke(file.kind, () => hooks[file.kind]?.(file), emit, file)
      }
    },
  }
}

/**
 * Bind project analysis callbacks to the rule's active reporting scope.
 * @param hooks - Hooks registered by this rule.
 * @param reporter - Scoped reporting and synchronous invocation functions.
 * @param project - Collector for findings without a file.
 * @returns Optional callbacks for dependency and size analysis.
 */
function analysisHooks(
  hooks: RuleHooks,
  { invoke, report }: ReturnType<typeof createRuleReporter>,
  project: MatchEmitter,
) {
  return {
    /**
     * Project callbacks may depend on state accumulated by every file visitor.
     */
    requiresFullVisit: !!(hooks.references ?? hooks.end),
    references: hooks.references
      ? (graph: ReferenceGraph) =>
          invoke('references', () => hooks.references?.(graph), project)
      : undefined,
    duplicateAsset: hooks.duplicateAsset
      ? (file: RuleFile, original: string, emit: MatchEmitter) =>
          invoke(
            'duplicateAsset',
            () => hooks.duplicateAsset?.(file, original),
            emit,
            file,
          )
      : undefined,
    budget: hooks.sizeBudget && {
      ...hooks.sizeBudget,
      check(bytes: number, limit: number, emit: MatchEmitter) {
        if (bytes > limit) {
          invoke(
            'sizeBudget',
            () => report({ offset: 0, feature: `${bytes} B > ${limit} B` }),
            emit,
          )
        }
      },
    },
  }
}
