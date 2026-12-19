import type {
  PlatformHooks,
  MatchEmitter,
  HostApi,
  DependencyHandler,
} from '@mp-doctor/types'
import { walk } from 'yuku'
import type * as t from 'yuku'
import { createScriptBindings, type Bindings } from './bindings'
import { assignmentFilter, needsScriptWalk } from './candidates'
import type { requiredModules } from './execution'
import { execution } from './execution'
import type { ExportLookup } from './exports'
import { GLOBAL_NAMES } from './features'
import { literal } from './guards'
import type { InstanceLookup } from './instance-modules'
import { instanceCall } from './instances'
import { hostFunction, method } from './methods'
import { constructorPattern } from './regexp'
import { syntax } from './syntax'

/**
 * Capability data and export lookup shared across a single traversal.
 */
export type ScriptContext = {
  /**
   * Follow host aliases only for subscribed script checks.
   */
  traceHost?: boolean
  /**
   * Resolve dependencies only for subscribed prototype methods. Omit to check all methods.
   */
  events?: ReadonlySet<string> | undefined
  /**
   * Check regular expression syntax features and report parse errors.
   * @default true
   */
  regexp?: boolean
  /**
   * Polyfills required by the target engines.
   */
  needed: ReturnType<typeof requiredModules>
  /**
   * Resolve possible module methods before reporting prototype calls.
   */
  hasExport: ExportLookup
  /**
   * Optional host API versions for the current platform.
   */
  host: HostApi | undefined
  /**
   * Platform checks for resolved instance calls.
   */
  instanceCall?: PlatformHooks['instanceCall']
  /**
   * Platform checks for direct host method calls after lexical resolution.
   */
  hostCall?: (
    method: string,
    call: t.CallExpression,
    emit: MatchEmitter,
  ) => void
}

/**
 * Script options and lazy name resolution shared by call visitors.
 */
type ScanContext = ScriptContext & {
  /**
   * A computed module specifier may invalidate static migration advice.
   */
  dynamicLoad?: () => void
  /**
   * Resolve local imports used by instance method calls.
   */
  loadInstance?: InstanceLookup | undefined
}

/**
 * Bindings and reporter for a single script traversal.
 */
export type VisitContext = ScanContext & {
  /**
   * Bindings of the current source file.
   */
  bindings: Bindings
  /**
   * Record findings with phase and polyfill information.
   */
  emit: MatchEmitter
}

/**
 * Filter out external modules and track the time zone plugin separately.
 * @param emit - Record a finding.
 * @param link - Validate a relative path.
 * @returns A dependency handler for static script paths.
 */
function scriptLink(
  emit: MatchEmitter,
  link: DependencyHandler,
): DependencyHandler {
  return (specifier, offset, kind) => {
    if (/(?:^|\/)dayjs\/plugin\/timezone(?:\.js)?$/.test(specifier)) {
      emit('js/dayjs-timezone', offset)
    }

    if (/^(?:\.|\/)/.test(specifier)) {
      link(specifier, offset, kind)
    }
  }
}

/**
 * Restrict binding lookups to built-ins with statically inspected arguments.
 * @param callee - Target of a call or constructor.
 * @returns Whether the target names a loader or regular expression constructor.
 */
function isLoaderOrRegExp(callee: t.Node): callee is t.Identifier {
  return (
    callee.type === 'Identifier' &&
    (callee.name === 'require' || callee.name === 'RegExp')
  )
}

/**
 * Collect static imports, re-exports and dynamic imports with literal sources.
 * @param emit - Report dynamic imports independently of static resolution.
 * @param link - Report a dependency at its declaration or call offset.
 * @param dynamicLoad - Mark unresolved imports for size analysis.
 * @returns Visitors for ECMAScript module references.
 */
function moduleLinks(
  link: DependencyHandler,
  emit: MatchEmitter,
  dynamicLoad?: () => void,
) {
  function declaration(
    node:
      | t.ImportDeclaration
      | t.ExportAllDeclaration
      | t.ExportNamedDeclaration,
  ) {
    if (node.source) {
      link(node.source.value, node.start, 'import')
    }
  }

  return {
    ImportDeclaration: declaration,
    ExportAllDeclaration: declaration,
    ExportNamedDeclaration: declaration,
    ImportExpression(node) {
      emit('js/dynamic-import', node.start)
      const specifier = literal(node.source)

      if (specifier != null) {
        link(specifier, node.start, 'import')
      } else {
        dynamicLoad?.()
      }
    },
  } satisfies t.Visitors
}

/**
 * Dispatch calls and constructors after unwrapping optional member chains.
 * @param visit - Platform rules and lexical bindings.
 * @param state - Execution phase and polyfill tracking.
 * @param link - Dependency handler for literal require calls.
 * @returns Shared visitor for calls and constructors.
 */
function callVisitor(
  visit: VisitContext,
  state: ReturnType<typeof execution>,
  link: DependencyHandler,
) {
  function requireCall(
    node: t.CallExpression | t.NewExpression,
    ctx: t.WalkContext,
  ) {
    const first = literal(node.arguments[0])

    if (first == null) {
      visit.dynamicLoad?.()

      return
    }

    if (node.type === 'CallExpression') {
      state.require(node, ctx)
    }

    link(first, node.start, 'require')
  }

  return function call(
    node: t.CallExpression | t.NewExpression,
    ctx: t.WalkContext,
  ) {
    // Parentheses around an optional member put the chain inside the callee.
    const callee =
      node.callee.type === 'ChainExpression'
        ? node.callee.expression
        : node.callee

    if (instanceCall(visit, node, callee, ctx)) {
      return
    }

    if (callee.type === 'MemberExpression') {
      method(node, ctx, callee, visit)

      return
    }

    if (!isLoaderOrRegExp(callee)) {
      return
    }

    if (visit.bindings.local(callee, ctx)) {
      return
    }

    if (callee.name === 'require') {
      requireCall(node, ctx)

      return
    }

    const first = literal(node.arguments[0])

    if (first != null && visit.regexp !== false) {
      constructorPattern(first, node.arguments, node.start, visit.emit)
    }
  }
}

/**
 * Traverse generated JavaScript and skip globals shadowed by local bindings.
 * @param ast - Shared syntax tree.
 * @param collect - File collector.
 * @param check - Collect static dependencies.
 * @param context - Browser polyfill requirements and module export lookup.
 * @example
 * ```typescript
 * import { scriptAst } from '@mp-doctor/rule-sdk/runtime'
 * import { javascript, requiredModules } from '@mp-doctor/rules/analyzers'
 * javascript(scriptAst('Intl.x'), console.log, console.log, {
 *   needed: requiredModules({}), host: undefined, hasExport: () => false,
 * })
 * ```
 */
export function javascript(
  ast: t.SourceFile,
  collect: MatchEmitter,
  check: DependencyHandler,
  context: ScriptContext,
) {
  walkScript(ast, collect, check, context)
}

/**
 * Retain calls to platform globals missing from the shared candidate pattern.
 * @param code - Source text before identifier escape decoding.
 * @param host - Global API definitions for this adapter.
 * @returns Whether the script needs an unfiltered traversal.
 */
function hasHostFunctions(code: string, host?: HostApi) {
  const versions = host?.globalVersions

  return (
    versions !== undefined &&
    Object.keys(versions).some(
      name => !GLOBAL_NAMES.has(name) && code.includes(name),
    )
  )
}

/**
 * Filter only indexed scripts in scans that allow deferred resolution.
 * Standalone callers can supply edited trees whose original text is stale.
 * @param ast - Parsed script with its original source.
 * @param collect - File collector.
 * @param check - Static dependency callback.
 * @param context - Script checks, platform hooks and permission to filter by source.
 */
export function walkScript(
  ast: t.SourceFile,
  collect: MatchEmitter,
  check: DependencyHandler,
  context: ScanContext & {
    /**
     * Allow the shared analyzer to skip ranges without possible matches.
     */
    filterSource?: boolean
  },
) {
  // The static candidate pattern excludes adapter-defined function names.
  // Escaped identifiers already pass the shared source filter.
  const filterSource =
    context.filterSource === true && !hasHostFunctions(ast.source, context.host)
  const host = context.host?.global

  if (filterSource && !needsScriptWalk(ast.source, host)) {
    return
  }

  const bindings = createScriptBindings(ast, host)
  const state = execution(bindings, context.needed, collect)
  const { emit } = state
  const visit = { ...context, bindings, emit }
  const link = scriptLink(emit, check)

  const call = callVisitor(visit, state, link)

  walk(ast.program, {
    Function: state.functions,
    // An assignment can use an instance initialized outside the skipped range.
    ...(filterSource &&
      context.traceHost !== true &&
      assignmentFilter(ast.source, host)),
    CallExpression(node, ctx) {
      hostFunction(node, ctx, visit)
      call(node, ctx)
    },
    NewExpression: call,
    ...syntax(bindings, emit, context.regexp, context.host?.globalVersions),
    ...moduleLinks(link, emit, context.dynamicLoad),
  })
}
