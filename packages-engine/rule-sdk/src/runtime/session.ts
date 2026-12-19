import type {
  MatchEmitter,
  FileKind,
  DependencyHandler,
  PlatformAdapter,
  PlatformContext,
  PlatformHooks,
  RuleDefinition,
  RuleFile,
  RuleId,
  AnalyzerFactory,
  FileAnalyzer,
} from '@mp-doctor/types'
import { projectAnalysis } from './analysis'
import { fileKinds } from './files'
import { createRunner } from './runner'
import { scriptCache } from './scripts'
import { syncResult } from './sync'

/**
 * Include only rules enabled for this scan, keyed by their fully qualified registered IDs.
 */
type ActiveRules = ReadonlyMap<RuleId, { rule: RuleDefinition }>

/**
 * Index listeners by event. Preserve event order and dispatch each match only to subscribed rules.
 * @param runners - Rule instances for the current project.
 * @returns Event dispatcher bound to the current file or subpackage.
 */
function createEventDispatcher(runners: ReturnType<typeof createRunner>[]) {
  type Listener = ReturnType<typeof createRunner>['listeners'][number]
  const index = new Map<string, Listener[]>()

  for (const runner of runners) {
    for (const listener of runner.listeners) {
      const group = index.get(listener.source) ?? []

      group.push(listener)
      index.set(listener.source, group)
    }
  }

  const dispatch =
    (emit: MatchEmitter, file?: RuleFile): MatchEmitter =>
    (source, offset, details) => {
      const handlers = index.get(source)

      if (!handlers) {
        return
      }

      for (const listener of handlers) {
        listener.handle({ ...details, offset }, emit, file)
      }
    }

  // Provisional matches must not reach user callbacks or custom rule filters.
  function canDefer(source: RuleId) {
    return index.get(source)?.every(listener => listener.passthrough) === true
  }

  return {
    dispatch,
    events: new Set(index.keys()),
    canDefer,
  }
}

/**
 * Select the default reference analyzer and any analyzers requested by rules.
 * @param context - Reference settings for this scan.
 * @param runners - Enabled rule instances.
 * @returns Unique factories in initialization order.
 */
function analyzerFactories(
  context: PlatformContext,
  runners: ReturnType<typeof createRunner>[],
) {
  const factories = new Set<AnalyzerFactory>()

  if (context.recordReference && context.referenceAnalyzer) {
    factories.add(context.referenceAnalyzer)
  }

  for (const { analyzer } of runners) {
    if (analyzer) {
      factories.add(analyzer)
    }
  }

  return factories
}

/**
 * Deduplicate analyzers by factory reference so host checks and shared traversal use the same file object.
 * @param adapter - Current platform.
 * @param context - Project files and configuration.
 * @param runners - Enabled rule instances.
 * @param canDefer - Check that no custom listener can observe provisional matches.
 * @returns Platform hooks and analysis function for this scan.
 */
function createAnalysisPlan(
  adapter: PlatformAdapter,
  context: PlatformContext,
  runners: ReturnType<typeof createRunner>[],
  canDefer: (source: RuleId) => boolean,
) {
  const { deferScript, ...shared } = context
  const project: PlatformContext = shared
  const hooks =
    syncResult(adapter.setup?.(project), `Platform ${adapter.name} setup`) ?? {}
  const factories = analyzerFactories(context, runners)

  // Platform script inspectors can observe dependency lookup order.
  const inspectScripts =
    hooks.inspect !== undefined &&
    hooks.inspectKinds?.includes('script') !== false

  if (deferScript && !inspectScripts) {
    project.deferScript = (source, dependency, test, report) =>
      canDefer(source) && deferScript(source, dependency, test, report)
  }

  const analyzers = Array.from(factories, factory =>
    syncResult(
      factory(project, adapter, hooks),
      'Shared analyzer initialization',
    ),
  )

  const plans = new Map(
    fileKinds.map(kind => {
      const selected = analyzers.filter(
        analyze => analyze.kinds?.includes(kind) ?? true,
      )
      const analyze = fileAnalyzer({ adapter, hooks, context }, kind, selected)
      const visitors = runners.filter(runner =>
        runner.visitKinds.includes(kind),
      )
      const parse =
        !!analyze ||
        visitors.length > 0 ||
        ((kind === 'script' || kind === 'style') &&
          context.events?.has('parse/error') === true)

      // Match handlers can observe the same parsed file as script visitors.
      const reuseScriptAst =
        kind === 'script' &&
        !inspectScripts &&
        !visitors.length &&
        selected.every(analyzer => analyzer.reuseScriptAst === true) &&
        runners.every(runner =>
          runner.listeners.every(item => !item.observesFile),
        )

      return [kind, { visitors, analyze, parse, reuseScriptAst }]
    }),
  )

  return {
    hooks,
    plans,
  }
}

/**
 * Combine analyzers and platform hooks in execution order for a single file type.
 * @param project - Platform checks, resolution methods and reference sink.
 * @param kind - Current file type.
 * @param analyzers - Selected shared analyzers.
 * @returns File analyzer, or undefined if no checks apply.
 */
function fileAnalyzer(
  {
    adapter,
    hooks,
    context,
  }: {
    adapter: PlatformAdapter
    hooks: PlatformHooks
    context: PlatformContext
  },
  kind: FileKind,
  analyzers: FileAnalyzer[],
) {
  const inspect =
    hooks.inspectKinds?.includes(kind) === false ? undefined : hooks.inspect

  if (!analyzers.length && !inspect) {
    return undefined
  }

  return (file: RuleFile, emit: MatchEmitter) => {
    const label = `Platform ${adapter.name} in ${file.filename}`
    const resolveLink: DependencyHandler = (specifier, offset, category) => {
      syncResult(
        hooks.check?.(file.filename, emit, specifier, offset),
        `${label} check`,
      )

      if (context.recordReference && category) {
        const to = syncResult(
          hooks.resolve?.(file.filename, specifier),
          `${label} resolve`,
        )

        if (to !== undefined) {
          context.recordReference({
            from: file.filename,
            to,
            kind: category,
            offset,
          })
        }
      }
    }

    const { measure } = context
    const link: DependencyHandler = measure
      ? (specifier, offset, category) =>
          measure('dependencies', () =>
            resolveLink(specifier, offset, category),
          )
      : resolveLink

    for (const analyze of analyzers) {
      syncResult(
        analyze(file, emit, link),
        `Shared analyzer for ${file.filename}`,
      )
    }

    syncResult(inspect?.call(hooks, file, emit, link), `${label} inspect`)
  }
}

/**
 * Allow analyzers and platforms to emit events only while processing the current file or aggregating results.
 * @param dispatch - Dispatch matches by event ID.
 * @param run - Synchronous callback for the current phase.
 */
function withEvents(
  dispatch: ReturnType<typeof createEventDispatcher>['dispatch'],
  run: (send: ReturnType<typeof createEventDispatcher>['dispatch']) => void,
) {
  let active = true

  try {
    run((emit, file) => {
      const send = dispatch(emit, file)

      return (...args) => {
        if (!active) {
          throw new Error(
            'Analysis events can only be emitted inside a synchronous hook',
          )
        }

        send(...args)
      }
    })
  } finally {
    active = false
  }
}

/**
 * Instantiate only enabled rules and look up their options by registered ID.
 * @param active - Rule table for this scan.
 * @param platform - Platform name.
 * @param context - Project configuration and option accessors.
 * @param project - Project-level report function.
 * @returns Rule instances in registration order.
 */
function instantiate(
  active: ActiveRules,
  platform: string,
  context: PlatformContext,
  project: MatchEmitter,
) {
  return Array.from(active, ([id, { rule }]) =>
    createRunner(
      id,
      rule,
      { platform, targets: context.targets, options: context.options(id) },
      project,
    ),
  )
}

/**
 * Reuse the subpackage sizes computed for this scan and run subpackage hooks in registration order.
 * @param runners - Existing rule instances.
 * @param sizes - Map from subpackage roots to total file sizes in bytes.
 * @param maxPackageBytes - Size limit configured by the project.
 * @param collect - Factory for subpackage diagnostic collectors.
 */
function checkPackages(
  runners: ReturnType<typeof createRunner>[],
  sizes: ReadonlyMap<string, number>,
  maxPackageBytes: number | undefined,
  collect: (pkg: string) => MatchEmitter,
) {
  for (const { visitPackage } of runners) {
    if (visitPackage) {
      for (const [name, size] of sizes) {
        visitPackage({ name, size, maxPackageBytes }, collect(name))
      }
    }
  }
}

/**
 * Use event subscriptions and file hooks to decide which files to read, parse, and traverse.
 * @param adapter - Current platform.
 * @param project - Project context and duplicate detection state.
 * @param runners - Rule instances enabled for this scan.
 * @param sizes - Package sizes including all selected files.
 * @returns Platform hooks, file access scope, and execution methods.
 */
function fileVisitors(
  adapter: PlatformAdapter,
  project: ReturnType<typeof projectAnalysis>,
  runners: ReturnType<typeof createRunner>[],
  sizes: Map<string, number>,
) {
  const { context, duplicates } = project
  const beforeFileRunners = runners.filter(runner => runner.beforeFile)
  const { dispatch, events, canDefer } = createEventDispatcher(runners)
  const { parseScript, parse } = measuredParsers(context)
  const analysis = createAnalysisPlan(
    adapter,
    { ...context, events, parseScript },
    runners,
    canDefer,
  )
  const { hooks } = analysis

  /**
   * Include a file in package totals even when the caller reuses its diagnostics.
   * @param pkg - Owning subpackage root or the empty string for the main package.
   * @param size - Artifact size in bytes.
   */
  function count(pkg: string, size: number) {
    sizes.set(pkg, (sizes.get(pkg) ?? 0) + size)
  }

  return {
    hooks,
    dispatch,
    count,
    /**
     * Check whether the current file type has a raw text hook, parser, or file visitor.
     * @param kind - Artifact type determined by the platform's file extensions.
     * @returns Whether to process the file contents. Use count for files skipped by visit.
     */
    needsFile(kind: FileKind) {
      return (
        (kind === 'asset' && !!duplicates) ||
        beforeFileRunners.length > 0 ||
        analysis.plans.get(kind)?.parse === true
      )
    },
    /**
     * When rules subscribe to parse errors, validate adjacent source maps even for files with no other findings.
     */
    checksMaps: events.has('parse/error'),
    visit(file: RuleFile, emit: MatchEmitter) {
      count(file.package, file.size)

      for (const runner of beforeFileRunners) {
        runner.beforeFile?.(file, emit)
      }

      duplicates?.visit(file, emit)

      const plan = analysis.plans.get(file.kind)

      if (plan?.parse !== true) {
        return
      }

      const parsed = parse(file, dispatch(emit, file), plan.reuseScriptAst)

      const { analyze, visitors } = plan

      if (parsed && analyze) {
        withEvents(dispatch, send => analyze(parsed, send(emit, parsed)))
      }

      for (const runner of visitors) {
        runner.visit(parsed ?? file, emit)
      }
    },
  }
}

/**
 * Validate package sharing checks before using them in size recommendations.
 * @param hooks - Hooks returned by this scan's adapter.
 * @param platform - Platform ID used to identify invalid callbacks.
 * @returns A synchronous policy when the adapter declares one.
 */
function packagePolicy(hooks: PlatformHooks, platform: string) {
  const check = hooks.canReferencePackage?.bind(hooks)

  return (
    check &&
    ((from: string, to: string) =>
      syncResult(check(from, to), `Platform ${platform} canReferencePackage`))
  )
}

/**
 * Create an isolated synchronous session for scans and individual rule tests.
 * @param adapter - Platform providing file extensions and project hooks.
 * @param context - Validated options, targets, and file readers.
 * @param active - Rules participating in this analysis.
 * @param collect - Create a diagnostic collector for each subpackage. An empty string denotes the project root.
 * @returns Project lifecycle methods, file ownership lookup, and file visitors.
 * @example
 * ```typescript
 * import { createRuleSession } from '@mp-doctor/rule-sdk/runtime'
 * import { rules } from '@mp-doctor/rules'
 * const session = createRuleSession({ name: 'demo', defaultOutDir: 'build' }, {
 *   files: new Set(['a.js']), read: () => 'Intl.x', targets: {},
 *   maxPackageBytes: undefined, options: () => undefined,
 * }, new Map([['js/no-intl', { rule: rules['js/no-intl'] }]]), () => console.log)
 * session.start()
 * session.needsFile('script') // true
 * session.needsFile('style') // false
 * session.visit({ filename: 'a.js', kind: 'script', code: 'Intl.x', size: 6, package: '' }, console.log)
 * session.count('', 128) // Include a skipped asset in the main package total.
 * session.end()
 * ```
 */
export function createRuleSession(
  adapter: PlatformAdapter,
  context: PlatformContext,
  active: ActiveRules,
  collect: (pkg: string) => MatchEmitter,
) {
  const runners = instantiate(active, adapter.name, context, collect(''))
  const sizes = new Map<string, number>()
  const analysis = projectAnalysis(runners, context)
  const { hooks, dispatch, ...visitors } = fileVisitors(
    adapter,
    analysis,
    runners,
    sizes,
  )

  return {
    sizes,
    dispatch,
    ...visitors,
    /**
     * Cached findings alone cannot reconstruct state held by project rules.
     */
    requiresFullVisit: runners.some(runner => runner.requiresFullVisit),
    /**
     * Share the adapter's package constraints with post-scan size analysis.
     */
    canReferencePackage: packagePolicy(hooks, adapter.name),
    references: analysis.references,
    duplicateAssets: analysis.duplicates?.duplicates,
    budgets: analysis.limits.budgets,
    get totalBudget() {
      return analysis.limits.totalBudget
    },
    owner(filename: string) {
      return (
        syncResult(hooks.owner?.(filename), `Platform ${adapter.name} owner`) ??
        ''
      )
    },
    start() {
      for (const runner of runners) {
        runner.start()
      }
    },
    end() {
      withEvents(dispatch, send =>
        syncResult(
          hooks.end?.(sizes, pkg => send(collect(pkg))),
          `Platform ${adapter.name} end`,
        ),
      )
      checkPackages(runners, sizes, context.maxPackageBytes, collect)
      analysis.limits.check(sizes, collect)

      if (context.measure) {
        context.measure('dependencies', () => analysis.finish())
      } else {
        analysis.finish()
      }

      for (const runner of runners) {
        runner.end()
      }
    },
  }
}

/**
 * Include forward script lookups in parse time without wrapping ordinary scans.
 * @param context - File reader and optional phase timer.
 * @returns Shared parsers for the current session.
 */
function measuredParsers(context: PlatformContext) {
  const parsers = scriptCache(context.read)
  const { measure } = context

  if (!measure) {
    return parsers
  }

  return {
    parse(...args: Parameters<typeof parsers.parse>) {
      return measure('parse', () => parsers.parse(...args))
    },
    parseScript(name: string) {
      return measure('parse', () => parsers.parseScript(name))
    },
  }
}
