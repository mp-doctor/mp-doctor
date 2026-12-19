import { defineRule } from '@mp-doctor/rule-sdk'
import { syncResult } from '@mp-doctor/rule-sdk/runtime'
import type {
  FileKind,
  MatchEmitter,
  DependencyHandler,
  PlatformAdapter,
  PlatformContext,
  PlatformHooks,
  PlatformRule,
  RuleId,
  AnalyzerFactory,
  FileAnalyzer,
} from '@mp-doctor/types'
import type { SourceFile } from 'yuku'
import { createStyleAnalyzer } from './css/analyze'
import { walkScript } from './javascript/analyze'
import { requiredModules } from './javascript/execution'
import { createExportIndex, exportIndex } from './javascript/exports'
import { PROTOTYPE_KEYS, PROTOTYPE_RULES } from './javascript/features'
import { instanceModules } from './javascript/instance-modules'

/**
 * Select shared traversals by event subscription. Platform references can occur in scripts and stylesheets.
 * Detecting syntax errors in regular expressions and selectors also requires the corresponding traversal.
 * @param events - Events subscribed to for this scan. Optional for standalone calls.
 * @param adapter - Platform host rule.
 * @param hooks - Enabled reference and selector checks.
 * @returns File types that require the shared analyzer.
 */
function analyzerKinds(
  events: ReadonlySet<string> | undefined,
  adapter: PlatformAdapter,
  hooks: PlatformHooks,
) {
  const kinds: FileKind[] = []

  if (!events || events.has('parse/error') || hooks.check) {
    return ['script', 'style'] as const
  }

  const sources = [...events]

  if (
    hooks.instanceCall ||
    hooks.hostCall ||
    sources.some(
      id =>
        id.startsWith('js/') ||
        id.startsWith('regexp/') ||
        id === adapter.host?.rule,
    )
  ) {
    kinds.push('script')
  }

  if (hooks.selector || sources.some(id => id.startsWith('css/'))) {
    kinds.push('style')
  }

  return kinds
}

/**
 * Leave lookup synchronous when the first match would load a source map that
 * belongs to a file with no confirmed diagnostics.
 * @param project - Indexed files and enabled analysis events.
 * @param filename - Script containing the method call.
 * @returns Conditional reporting hook when source maps are absent or already checked.
 */
function deferredLookup(project: PlatformContext, filename: string) {
  return project.events?.has('parse/error') === false &&
    project.files.has(`${filename}.map`)
    ? undefined
    : project.deferScript
}

/**
 * Parsing regexp syntax also surfaces errors reported by the shared parse rule.
 * @param events - Enabled event IDs, or undefined to run all checks.
 * @returns Whether to invoke the regexp parser.
 */
function needsRegExp(events: PlatformContext['events']) {
  return (
    !events ||
    events.has('parse/error') ||
    [...events].some(id => id.startsWith('regexp/'))
  )
}

/**
 * Share module resolution across host aliases and instance methods.
 * @param project - Event subscriptions and script index.
 * @param adapter - Selected platform.
 * @param hooks - Platform call subscribers.
 * @returns Whether calls need lexical tracing.
 */
function traceCalls(
  project: PlatformContext,
  adapter: PlatformAdapter,
  hooks: PlatformHooks,
) {
  return (
    !!adapter.host &&
    (!project.events ||
      project.events.has(adapter.host.rule) ||
      !!hooks.hostCall ||
      !!hooks.instanceCall)
  )
}

/**
 * Enforce the synchronous contract at the platform boundary.
 * @param hook - Optional instance subscriber.
 * @param label - Adapter and file for hook errors.
 * @returns Callback bound to the current script.
 */
function instanceHook(
  hook: PlatformHooks['instanceCall'],
  label: string,
): PlatformHooks['instanceCall'] {
  return (
    hook &&
    ((method, offset, report) => {
      syncResult(hook(method, offset, report), `${label} instanceCall`)
    })
  )
}

/**
 * Keep script export lookups and polyfill requirements scoped to this scan.
 * @param project - Indexed files and enabled analysis events.
 * @param adapter - Host global and API versions.
 * @param hooks - Platform callbacks for host calls and dependency resolution.
 * @returns A visitor for scripts with a shared syntax tree.
 */
function createScriptAnalyzer(
  project: PlatformContext,
  adapter: PlatformAdapter,
  hooks: PlatformHooks,
) {
  const { events, parseScript, read } = project
  const shouldCheckRegExp = needsRegExp(events)
  const needsExportIndex = !events || PROTOTYPE_RULES.some(id => events.has(id))
  const index =
    needsExportIndex && parseScript && hooks.resolve
      ? createExportIndex(parseScript, read, PROTOTYPE_KEYS)
      : undefined
  const traceHost = traceCalls(project, adapter, hooks)
  const modules = traceHost
    ? instanceModules(project, hooks.resolve)
    : undefined
  const hasExport = index?.lookup ?? exportIndex(read)
  const filterSource = !!index && !!project.deferScript
  let requiredEnginesByModule: ReturnType<typeof requiredModules> | undefined

  return (
    filename: string,
    ast: SourceFile,
    emit: MatchEmitter,
    link: DependencyHandler,
  ) => {
    const label = `Platform ${adapter.name} in ${filename}`

    // Forward references need the actual exports even when no visitors run.
    index?.record(filename, ast)
    requiredEnginesByModule ??= requiredModules(project.targets)
    walkScript(ast, emit, link, {
      events,
      filterSource,
      loadInstance: modules?.(filename, ast),
      dynamicLoad: () => project.recordDynamicLoad?.(filename),
      regexp: shouldCheckRegExp,
      host: adapter.host,
      traceHost,
      instanceCall: instanceHook(hooks.instanceCall, label),
      hostCall(method, call, report) {
        syncResult(
          hooks.hostCall?.(filename, method, call, report),
          `${label} hostCall`,
        )
      },
      needed: requiredEnginesByModule,
      hasExport(specifier, key) {
        return (
          /^(?:\.|\/)/.test(specifier) &&
          hasExport(
            syncResult(
              hooks.resolve?.(filename, specifier),
              `${label} resolve`,
            ),
            key,
            deferredLookup(project, filename),
          )
        )
      },
    })
  }
}

/**
 * Share the module index and polyfill requirements across a scan and run shared checks once per script or stylesheet.
 * @param project - Target versions and project file readers.
 * @param adapter - Host APIs and platform name.
 * @param hooks - Platform hooks for module resolution and selector checks.
 * @returns File analysis function that reuses parsed syntax trees.
 * @example
 * ```typescript
 * import { defineRule } from '@mp-doctor/rule-sdk'
 * import { createAnalyzer } from '@mp-doctor/rules'
 * const rule = defineRule({
 *   meta: { name: 'intl', category: 'quality', description: 'Intl', suggestion: 'Check the runtime environment.' },
 *   create({ report }) {
 *     return { analyzer: createAnalyzer, matches: { 'js/no-intl': report } }
 *   },
 * })
 * ```
 */
export const createAnalyzer: AnalyzerFactory = (project, adapter, hooks) => {
  const { events } = project
  const kinds = analyzerKinds(
    project.recordReference ? undefined : events,
    adapter,
    hooks,
  )
  const scripts = createScriptAnalyzer(project, adapter, hooks)
  let styles: ReturnType<typeof createStyleAnalyzer> | undefined

  const analyze: FileAnalyzer = (file, emit, link) => {
    const { filename, ast } = file

    if (ast && 'program' in ast) {
      scripts(filename, ast, emit, link)
    } else if (ast?.type === 'root') {
      const label = `Platform ${adapter.name} in ${filename}`

      styles ??= createStyleAnalyzer(events, hooks, !!project.recordReference)
      styles(
        ast,
        (type, offset) =>
          syncResult(
            hooks.selector?.(filename, type, offset, emit),
            `${label} selector`,
          ),
        emit,
        link,
      )
    }
  }

  return Object.assign(analyze, { kinds, reuseScriptAst: true })
}

/**
 * Let the current rule report a specific event from a shared analyzer or platform.
 * @template T - Type of the merged rule options.
 * @param source - Event ID to subscribe to, independent of the plugin's registered namespace.
 * @param definition - Metadata, option validation, and match filtering.
 * @returns A rule that can be tested independently or registered with a plugin.
 * @example
 * ```typescript
 * import { defineSharedRule } from '@mp-doctor/rules'
 * const rule = defineSharedRule('js/no-intl', {
 *   meta: { name: 'intl', category: 'quality', description: 'Intl', suggestion: 'Check the runtime environment.' },
 * })
 * ```
 */
export function defineSharedRule<T = undefined>(
  source: RuleId,
  definition: Omit<PlatformRule<T>, 'create'>,
) {
  return defineRule<T>({
    ...definition,
    create({ report }) {
      return {
        analyzer: createAnalyzer,
        matches: { [source]: report },
      }
    },
  })
}
