import type * as t from 'yuku'
import { property } from './guards'
import type { Selection } from './instance-bindings'
import { isUndefined } from './instance-calls'

/**
 * Tie a consumer to its exact selection. Awaiting a container does not unwrap
 * promises stored in its properties, and awaiting a property does not await its owner.
 */
export type Consumers = ReadonlyMap<Selection | undefined, 'await' | 'then'>

/**
 * Callbacks of one Promise chain link in the caller's scope.
 */
export interface PromiseLink {
  /**
   * Promise whose outcome determines the selected handler.
   */
  receiver: t.Node
  /**
   * Handler mapping the fulfilled value, if supplied.
   */
  fulfilled?: t.Node | undefined
  /**
   * Handler that can recover from rejection.
   */
  rejected?: t.Node | undefined
  /**
   * Cleanup callback whose normal return is discarded.
   */
  finalizer?: t.Node | undefined
}

/**
 * Treat explicit null and undefined like omitted handlers.
 * @param source - Scope for checking whether undefined is shadowed.
 * @param node - Positional handler argument.
 * @returns A candidate function expression or reference.
 */
function handler(source: t.SourceFile, node?: t.Node) {
  if (
    !node ||
    isUndefined(source, node) ||
    (node.type === 'Literal' && node.value === null)
  ) {
    return undefined
  }

  return node
}

/**
 * Decode handlers without binding a rejection reason to the successful value.
 * @param source - Scope of the chain.
 * @param call - Candidate call on a promise.
 * @returns A link when handler positions are statically known.
 */
function chainStep(
  source: t.SourceFile,
  call: t.CallExpression,
): PromiseLink | undefined {
  if (
    call.callee.type !== 'MemberExpression' ||
    call.arguments.some(arg => arg.type === 'SpreadElement')
  ) {
    return undefined
  }

  const receiver = call.callee.object
  const method = property(call.callee)
  const first = handler(source, call.arguments[0])

  if (method === 'then') {
    return {
      receiver,
      fulfilled: first,
      rejected: handler(source, call.arguments[1]),
    }
  }

  if (method === 'catch') {
    return {
      receiver,
      rejected: first,
    }
  }

  if (method === 'finally') {
    return {
      receiver,
      finalizer: first,
    }
  }

  return undefined
}

/**
 * Decode native promise operations only when their result is consumed.
 * @param source - Scope containing the potential global reference.
 * @param call - Awaited call or receiver of a promise handler.
 * @returns A resolved expression, an explicit rejection, or a chain link.
 */
export function promiseOperation(source: t.SourceFile, call: t.CallExpression) {
  const link = chainStep(source, call)

  if (link) {
    return {
      kind: 'chain' as const,
      link,
    }
  }

  const method = nativeMethod(source, call.callee)

  if (method === 'reject') {
    return {
      kind: 'reject' as const,
    }
  }

  const value = call.arguments[0]

  if (!value || value.type === 'SpreadElement') {
    return undefined
  }

  if (method === 'all' || method === 'allSettled') {
    return {
      kind: 'aggregate',
      method,
      value,
    } as const
  }

  if (value.type === 'ArrayExpression' && isChoice(method)) {
    return {
      kind: 'choice' as const,
      value,
    }
  }

  if (method === 'resolve') {
    return {
      kind: 'resolve' as const,
      value,
    }
  }

  return undefined
}

/**
 * Limit static promise operations to the unshadowed global constructor.
 * @param source - Script providing lexical bindings.
 * @param callee - Possible static method reference.
 * @returns A static method name, if available.
 */
function nativeMethod(source: t.SourceFile, callee: t.Node) {
  if (
    callee.type !== 'MemberExpression' ||
    callee.object.type !== 'Identifier' ||
    callee.object.name !== 'Promise' ||
    source.bindingOf(callee.object)
  ) {
    return undefined
  }

  return property(callee)
}

/**
 * Both combinators can fulfill with any successful element of the input.
 * @param method - Statically resolved native Promise operation.
 * @returns Whether each candidate fulfillment must be checked.
 */
function isChoice(method: string | null | undefined) {
  return method === 'any' || method === 'race'
}
