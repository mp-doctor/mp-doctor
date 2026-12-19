import type * as t from 'yuku'
import { is } from 'yuku/utils'
import type { VisitContext } from './analyze'
import { PROTOTYPE_KEYS } from './features'
import { isGuarded, property, reference } from './guards'
import type { Selection } from './instance-bindings'
import type { ScopedValue } from './instance-calls'
import { instanceOrigin } from './instance-origin'
import { nextValue } from './instance-values'
import { hostProbe } from './methods'

/**
 * Keep unrelated prototype lookups in the shared export index.
 * @param context - Host requirements and dependency resolver.
 * @param callee - Potential prototype call or local alias.
 * @returns Dependency resolver for candidate instance calls.
 */
function instanceLookup(context: VisitContext, callee: t.Node) {
  const key = callee.type === 'MemberExpression' ? property(callee) : undefined

  if (
    key != null &&
    PROTOTYPE_KEYS.has(key) &&
    context.host?.instanceVersions?.has(key) !== true
  ) {
    return undefined
  }

  return context.loadInstance
}

/**
 * Resolve a host method or instance factory in its defining scope.
 * @param context - Platform versions and local module lookup.
 * @param callee - Direct member access, extracted alias or returned method.
 * @returns Canonical API requirement and guard information for a known method.
 */
function instanceMethod(context: VisitContext, callee: t.Node) {
  const { host, bindings } = context

  if (!host || context.traceHost !== true) {
    return undefined
  }

  const load = instanceLookup(context, callee)
  const target = instanceOrigin(bindings.model(), callee, load)

  if (!target) {
    return undefined
  }

  const { call, source, key, guarded } = target

  if (call.type === 'Identifier') {
    return call.name === host.global
      ? {
          method: key,
          guarded,
          direct: true,
          minimum: directVersion(host.versions, key),
        }
      : undefined
  }

  const versions = host.instanceVersions?.get(key)

  if (!versions) {
    return undefined
  }

  const name = factoryName({ source, value: call.callee }, host.global, load)

  if (name === undefined || !versions.has(name)) {
    return undefined
  }

  return {
    method: `${name}().${key}`,
    guarded,
    direct: false,
    minimum: versions.get(name),
  }
}

/**
 * Resolve detached factory methods without recursively entering another call.
 * @param input - Callee in its defining module.
 * @param host - Configured platform global.
 * @param load - Resolver for static imports.
 * @returns Factory key when the receiver resolves to the unshadowed global.
 */
function factoryName(
  input: ScopedValue,
  host: string,
  load: VisitContext['loadInstance'],
) {
  const path: Selection[] = []
  const visited = new Set<string>()
  const seen = new Set<t.Node>()
  let current: ScopedValue | undefined = input

  while (current && !seen.has(current.value)) {
    const { source, value } = current

    seen.add(value)

    if (
      value.type === 'Identifier' &&
      value.name === host &&
      !source.bindingOf(value)
    ) {
      const key = path[0]?.key

      return path.length === 1 && typeof key === 'string' ? key : undefined
    }

    current = nextValue(current, path, visited, load) ?? undefined
  }

  return undefined
}

/**
 * Locate the token invoked at this call site.
 * @param callee - Resolved call target.
 * @returns Offset of the method name or extracted alias.
 */
function methodOffset(callee: t.Node) {
  return callee.type === 'MemberExpression'
    ? callee.property.start
    : callee.start
}

/**
 * Report host aliases and instance methods at the final call site.
 * @param context - Platform requirements and lexical bindings.
 * @param node - Invocation of a potential host or instance method.
 * @param callee - Call target with optional chain wrappers removed.
 * @param ctx - Enclosing branches used to identify guards.
 * @returns Whether a resolved host or instance method consumed the call.
 */
export function instanceCall(
  context: VisitContext,
  node: t.CallExpression | t.NewExpression,
  callee: t.Node,
  ctx: t.WalkContext,
) {
  if (!is.CallExpression(node) || context.host === undefined) {
    return false
  }

  const target = callTarget(callee, context.host.global)

  if (!target) {
    return false
  }

  const match = instanceMethod(context, target)

  if (!match) {
    return false
  }

  const offset = methodOffset(target)
  const { host, emit } = context
  const { method, direct } = match

  if (direct) {
    context.hostCall?.(method, node, emit)
  } else {
    context.instanceCall?.(method, offset, emit)
  }

  const { minimum } = match

  if (minimum !== undefined) {
    const feature = `${host.global}.${method}`
    const names = [reference(target), feature, hostProbe(host, method)]

    emit(host.rule, offset, {
      feature,
      minimum,
      guarded:
        match.guarded || isGuarded(node, ctx, context.bindings.model, ...names),
    })
  }

  return true
}

/**
 * Retain the invoked token after a bundler detaches a method with a comma expression.
 * @param node - Original callee.
 * @param host - Direct global calls are handled by the static method visitor.
 * @returns Candidate for alias and instance resolution.
 */
function callTarget(node: t.Node, host: string) {
  if (
    node.type === 'MemberExpression' &&
    node.object.type === 'Identifier' &&
    node.object.name === host
  ) {
    return undefined
  }

  const value =
    node.type === 'SequenceExpression' ? node.expressions.at(-1) : node

  if (is.oneOf(value, ['Identifier', 'MemberExpression', 'CallExpression'])) {
    return value
  }

  return undefined
}

/**
 * Ignore inherited properties when looking up a host threshold.
 * @param versions - Direct method table.
 * @param key - Canonical method name.
 * @returns Published requirement when present.
 */
function directVersion(versions: Record<string, string>, key: string) {
  return Object.hasOwn(versions, key) ? versions[key] : undefined
}
