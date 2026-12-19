import type { HostApi } from '@mp-doctor/types'
import type * as t from 'yuku'
import type { VisitContext } from './analyze'
import { receiverType } from './bindings'
import { moduleMethod } from './exports'
import { RULE_ID_BY_API, PROTOTYPE_NAMES, STATIC_RECEIVERS } from './features'
import { isGuarded, property } from './guards'

/**
 * Avoid constructing qualified names for unrelated method calls.
 * @param node - Object of a member expression.
 * @param host - Platform API configuration.
 * @returns Whether the receiver can name a static method.
 */
function staticReceiver(node: t.Node, host?: HostApi): node is t.Identifier {
  return (
    node.type === 'Identifier' &&
    (node.name === host?.global || STATIC_RECEIVERS.has(node.name))
  )
}

/**
 * Recognize static methods only when local declarations do not shadow the receiver.
 * @param context - Rule subscriptions and file-local name resolution.
 * @param ctx - Current call site.
 * @param site - Call or constructor and its receiver.
 * @param key - Member name.
 * @returns Matched rule and fully qualified member name.
 */
function staticMethod(
  context: VisitContext,
  ctx: t.WalkContext,
  { node, obj }: { node: t.CallExpression | t.NewExpression; obj: t.Node },
  key: string,
) {
  const { host, bindings } = context

  if (!staticReceiver(obj, host)) {
    return undefined
  }

  const feature = `${obj.name}.${key}`

  if (host && obj.name === host.global) {
    if (bindings.local(obj, ctx)) {
      return undefined
    }

    if (node.type === 'CallExpression') {
      context.hostCall?.(key, node, context.emit)
    }

    return hostMethod(host, key, feature)
  }

  const ruleId = RULE_ID_BY_API.get(feature)

  if (ruleId === undefined || bindings.local(obj, ctx)) {
    return undefined
  }

  return {
    rule: ruleId,
    feature,
    minimum: undefined,
    probe: undefined,
  }
}

/**
 * Build the guard expression for either a host method or a global function.
 * @param host - Platform capability probe configuration.
 * @param key - Unqualified capability name passed to the probe.
 * @returns Static guard name when the adapter supports capability checks.
 */
export function hostProbe(host: HostApi, key: string) {
  return host.probe === undefined
    ? undefined
    : `${host.global}.${host.probe}(${key})`
}

/**
 * Check the version table independently of platform-specific call hooks.
 * @param host - Runtime global and version data.
 * @param key - Static method name.
 * @param feature - Fully qualified API name.
 * @returns Version requirement and optional guard probe for a known API.
 */
function hostMethod(host: HostApi, key: string, feature: string) {
  if (!Object.hasOwn(host.versions, key)) {
    return undefined
  }

  return {
    rule: host.rule,
    feature,
    probe: hostProbe(host, key),
    minimum: host.versions[key],
  }
}

/**
 * Check unqualified host functions that have no dedicated JavaScript rule.
 * @param node - Potential direct invocation of a platform global.
 * @param ctx - Call position for guard checks.
 * @param context - Platform table and lexical scope of the current script.
 */
export function hostFunction(
  node: t.CallExpression,
  ctx: t.WalkContext,
  context: VisitContext,
) {
  const { host, bindings, emit } = context
  const { callee } = node

  if (callee.type !== 'Identifier' || !host?.globalVersions) {
    return
  }

  const { name } = callee

  if (!Object.hasOwn(host.globalVersions, name) || RULE_ID_BY_API.has(name)) {
    return
  }

  // Adapter-defined identifiers may be absent from the fast lexical index.
  const minimum = host.globalVersions[name]

  if (minimum === undefined || bindings.model().bindingOf(callee)) {
    return
  }

  emit(host.rule, callee.start, {
    feature: name,
    minimum,
    guarded: isGuarded(node, ctx, bindings.model, name, hostProbe(host, name)),
  })
}

/**
 * Check static APIs, host APIs, and potential prototype methods.
 * @param node - Method invocation.
 * @param ctx - Walk position of the call.
 * @param member - Method access expression.
 * @param context - Host versions and module export lookup.
 */
export function method(
  node: t.CallExpression | t.NewExpression,
  ctx: t.WalkContext,
  member: t.MemberExpression,
  context: VisitContext,
) {
  const key = property(member)

  if (key == null) {
    return
  }

  const { emit } = context
  const obj = member.object
  const offset = member.property.start

  const match = staticMethod(context, ctx, { node, obj }, key)

  if (match) {
    emit(match.rule, offset, {
      feature: match.feature,
      ...(match.minimum !== undefined ? { minimum: match.minimum } : {}),
      guarded: isGuarded(
        node,
        ctx,
        context.bindings.model,
        match.feature,
        match.probe,
      ),
    })

    return
  }

  const matchPrototype = prototype(obj, key, context, ctx)

  if (matchPrototype) {
    const { rule, confidence } = matchPrototype
    const name =
      obj.type === 'Identifier' ? `${obj.name}.${key}` : matchPrototype.feature

    const report = () =>
      emit(rule, offset, {
        confidence,
        guarded: isGuarded(node, ctx, context.bindings.model, name),
      })

    if (typeof matchPrototype.conditional === 'function') {
      matchPrototype.conditional(rule, report)
    } else {
      report()
    }
  }
}

/**
 * Distinguish literals, module exports, and receivers of unknown type.
 * @param obj - Method receiver.
 * @param key - Statically known method name.
 * @param context - Check whether the module exports a name.
 * @param ctx - Active walk position of the method call.
 * @returns Matching rule and confidence level.
 */
function prototype(
  obj: t.Node,
  key: string,
  context: VisitContext,
  ctx: t.WalkContext,
) {
  // Most member calls need no qualified prototype name or module lookup.
  const fallback = PROTOTYPE_NAMES.get(key)

  if (fallback === undefined) {
    return undefined
  }

  const type = receiverType(obj, ctx, context.bindings)

  if (type === null) {
    return undefined
  }

  const feature = type === undefined ? fallback : `${type}.prototype.${key}`
  const ruleId = RULE_ID_BY_API.get(feature)

  if (ruleId === undefined || context.events?.has(ruleId) === false) {
    return undefined
  }

  const exported = moduleMethod(context, obj, key, ctx)

  if (exported === true) {
    return undefined
  }

  return {
    rule: ruleId,
    feature,
    conditional: exported,
    confidence: type === undefined ? ('medium' as const) : ('high' as const),
  }
}
