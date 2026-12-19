import { createRequire } from 'node:module'
import { atLeast } from '@mp-doctor/rule-sdk/runtime'
import type {
  ExecutionPhase,
  Finding,
  Targets,
  MatchEmitter,
} from '@mp-doctor/types'
import type coreJs from 'core-js-compat'
import type * as t from 'yuku'
import { is } from 'yuku/utils'
import type { Bindings } from './bindings'
import { POLYFILL_BY_RULE_ID } from './polyfills'

/**
 * The package build resolves module prefixes and preserves core-js module order.
 * Missing minimum versions mean the engine still needs that polyfill.
 */
declare const MP_DOCTOR_POLYFILLS: {
  /**
   * First supported version by module and browser.
   */
  support: Record<string, Pick<Targets, 'ios' | 'chrome'>>
  /**
   * Entry points that load at least one tracked module.
   */
  entries: typeof coreJs.entries
}

/**
 * Source and watch builds use the installed compatibility tables directly.
 */
const BUNDLED_POLYFILLS =
  typeof MP_DOCTOR_POLYFILLS === 'undefined' ? undefined : MP_DOCTOR_POLYFILLS

/**
 * Source builds and extended version syntax use the installed resolver.
 */
const loadCompat: (id: 'core-js-compat') => typeof coreJs = createRequire(
  import.meta.url,
)

/**
 * Resolve numeric versions with the same three components as core-js-compat.
 * @param engine - Target browser.
 * @param version - Minimum requested version.
 * @returns Required modules in compatibility table order.
 */
function required(engine: 'ios' | 'chrome', version: string) {
  if (!BUNDLED_POLYFILLS || !/^\d+(?:\.\d+){0,2}$/.test(version)) {
    return loadCompat('core-js-compat')({
      targets: { [engine]: version },
      modules: [...POLYFILL_BY_RULE_ID.values()],
    }).list
  }

  return Object.keys(BUNDLED_POLYFILLS.support).filter(name => {
    const minimum = BUNDLED_POLYFILLS.support[name]?.[engine]

    return minimum === undefined || !atLeast(version, minimum)
  })
}

/**
 * Compute polyfill requirements once per scan and track them separately from native support in MDN.
 * @param targets - Resolved minimum versions.
 * @returns Browsers that need a polyfill, grouped by module.
 * @example
 * ```typescript
 * import { requiredModules } from '@mp-doctor/rules/analyzers'
 * requiredModules({ chrome: '80' }).get('es.array.at') // ['chrome']
 * ```
 */
export function requiredModules(targets: Targets) {
  const requiredEnginesByModule = new Map<
    string,
    NonNullable<Finding['polyfill']>['requiredBy']
  >()
  const browsers = { ios: targets.ios, chrome: targets.chrome }
  const engines = ['ios', 'chrome'] as const

  for (const engine of engines) {
    const version = browsers[engine]

    if (version === undefined) {
      continue
    }

    for (const name of required(engine, version)) {
      requiredEnginesByModule.set(name, [
        ...(requiredEnginesByModule.get(name) ?? []),
        engine,
      ])
    }
  }

  return requiredEnginesByModule
}

/**
 * Extract the name of an object method, function-valued property, or static string key.
 * @param member - Member of the registration object.
 * @returns Statically known lifecycle hook name.
 */
function hookName({ key, computed }: t.Property) {
  if (is.StringLiteral(key)) {
    return key.value
  }

  return !computed && key.type === 'Identifier' ? key.name : undefined
}

/**
 * Distinguish directly registered lifecycle hooks, immediately invoked functions, and ordinary callbacks.
 * @param node - Function being entered.
 * @param ctx - Walk position of the function.
 * @param bindings - Name resolution for lifecycle registrations.
 * @param outer - Execution phase of the enclosing function or module.
 * @returns Execution phase of the current function body.
 */
function phase(
  node: t.AliasMap['Function'],
  ctx: t.WalkContext,
  bindings: Bindings,
  outer: ExecutionPhase,
): ExecutionPhase {
  const member = ctx.parent

  if (
    is.CallExpression(member) &&
    member.callee === node &&
    !member.optional &&
    !node.generator
  ) {
    return outer
  }

  if (!is.Property(member) || member.value !== node) {
    return 'function'
  }

  const hook = hookName(member)

  if (hook === 'onLaunch' || hook === 'onLoad') {
    return lifecycle(hook, ctx, bindings)
  }

  return 'function'
}

/**
 * Resolve only direct registrations on the global App and Page functions.
 * @param hook - Statically known property name.
 * @param ctx - Current function's walk position.
 * @param bindings - File-local scope lookups.
 * @returns The phase of the registered callback.
 */
function lifecycle(
  hook: 'onLaunch' | 'onLoad',
  ctx: t.WalkContext,
  bindings: Bindings,
): ExecutionPhase {
  const registration = hook === 'onLaunch' ? 'App' : 'Page'
  const ancestors = ctx.ancestors()
  const object = ancestors.at(-2)
  const call = ancestors.at(-3)

  if (
    !is.ObjectExpression(object) ||
    !is.CallExpression(call) ||
    call.optional ||
    call.arguments[0] !== object ||
    call.callee.type !== 'Identifier' ||
    call.callee.name !== registration ||
    bindings.local(call.callee, ctx)
  ) {
    return 'function'
  }

  return registration === 'App' ? 'app-launch' : 'page-load'
}

/**
 * Register ESM polyfill imports up front and let the visitor add CommonJS calls in order.
 * @param program - Syntax tree for the current script.
 * @returns Modules loaded by the current file and a function to register more.
 */
function imports(program: t.Program) {
  const loaded = new Set<string>()

  function load(source: string) {
    const entries =
      BUNDLED_POLYFILLS?.entries ?? loadCompat('core-js-compat').entries
    const entry = source.replace(/\.js$/, '').replace(/\/index$/, '')

    if (!Object.hasOwn(entries, entry)) {
      return
    }

    for (const name of entries[entry] ?? []) {
      loaded.add(name)
    }
  }

  // Static ESM imports run before the module body. Register CommonJS calls in traversal order.
  for (const node of program.body) {
    if (node.type === 'ImportDeclaration') {
      load(node.source.value)
    }
  }

  return {
    load,
    loaded,
  }
}

/**
 * Track synchronous loading and execution context within a single script.
 * @param bindings - Shared syntax tree and file-local name resolution.
 * @param requiredEnginesByModule - Polyfills required by the target environments.
 * @param collect - File collector.
 * @returns Traversal callbacks and a collector that records the execution phase.
 */
export function execution(
  bindings: Bindings,
  requiredEnginesByModule: ReturnType<typeof requiredModules>,
  collect: MatchEmitter,
) {
  const stack: ExecutionPhase[] = ['module']
  const { load, loaded } = imports(bindings.source.program)

  const emit: MatchEmitter = (ruleId, offset, details) => {
    const current = stack.at(-1) ?? 'module'
    const moduleName = POLYFILL_BY_RULE_ID.get(ruleId)

    if (moduleName === undefined) {
      collect(ruleId, offset, { ...details, phase: current })

      return
    }

    const polyfill = {
      module: moduleName,
      loaded: loaded.has(moduleName),
      requiredBy: requiredEnginesByModule.get(moduleName) ?? [],
    }

    collect(ruleId, offset, {
      ...details,
      phase: current,
      polyfill,
      guarded: polyfill.loaded || details?.guarded === true,
    })
  }

  return {
    emit,
    require(node: t.CallExpression, ctx: t.WalkContext) {
      const first = node.arguments[0]

      if (
        !node.optional &&
        is.StringLiteral(first) &&
        ctx.parent?.type === 'ExpressionStatement' &&
        ctx.ancestors().at(-2)?.type === 'Program'
      ) {
        load(first.value)
      }
    },
    functions: {
      enter(node: t.AliasMap['Function'], ctx: t.WalkContext) {
        stack.push(phase(node, ctx, bindings, stack.at(-1) ?? 'module'))
      },
      leave() {
        stack.pop()
      },
    },
  }
}
