import type * as t from 'yuku'
import type { Selection } from './instance-bindings'
import type { ScopedValue } from './instance-calls'
import type { InstanceLookup } from './instance-modules'
import { promiseOperation, type PromiseLink } from './instance-promises'
import { functionResults } from './instance-returns'
import { nextValue, resolveFunction } from './instance-values'

/**
 * Determine whether a handler always throws or returns a rejected promise.
 * @param handler - Function reference in its caller's scope.
 * @param load - Scan-local lookup for imported handlers.
 * @param seen - Active call sites, including those in other modules.
 * @returns True only if no normal result can fulfill the chain.
 */
export function rejectsOnly(
  handler: ScopedValue,
  load: InstanceLookup,
  seen = new Set<string>(),
): boolean {
  const target = resolveFunction(handler, load)

  if (!target) {
    return false
  }

  const results = functionResults(target.source, target.value)

  return (
    results?.every(value =>
      rejectedPromise({ source: target.source, value }, load, seen),
    ) === true
  )
}

/**
 * A rejected receiver bypasses the fulfillment handler. A throwing finalizer
 * rejects either outcome, while a normal finalizer preserves the receiver.
 * @param source - Scope containing the promise chain.
 * @param link - Handlers and receiver at this step.
 * @param load - Scan-local lookup.
 * @param seen - Active call sites.
 * @returns Whether every possible handler path rejects.
 */
function rejectedLink(
  source: t.SourceFile,
  link: PromiseLink,
  load: InstanceLookup,
  seen: Set<string>,
): boolean {
  if (
    link.finalizer &&
    rejectsOnly({ source, value: link.finalizer }, load, seen)
  ) {
    return true
  }

  if (
    link.rejected &&
    !rejectsOnly({ source, value: link.rejected }, load, seen)
  ) {
    return false
  }

  return (
    (link.fulfilled !== undefined &&
      rejectsOnly({ source, value: link.fulfilled }, load, seen)) ||
    rejectedPromise({ source, value: link.receiver }, load, seen)
  )
}

/**
 * Check rejection before following a fulfillment handler that might ignore its
 * input. Follow stable bindings and imports without treating errors as values.
 * @param input - Candidate promise in its defining scope.
 * @param load - Lookup for local dependencies.
 * @param seen - Active calls on the current path.
 * @returns Whether the fulfillment handler is unreachable.
 */
export function rejectedPromise(
  input: ScopedValue,
  load: InstanceLookup,
  seen = new Set<string>(),
): boolean {
  const target = resolveInput(input, load)

  return (
    target?.value.type === 'CallExpression' &&
    rejectedCall(target.source, target.value, load, seen)
  )
}

/**
 * Resolve a promise or array alias without evaluating arbitrary calls.
 * @param input - Initial expression and its lexical scope.
 * @param load - Resolver for imported values.
 * @returns The underlying call or array when reached without a cycle.
 */
function resolveInput(input: ScopedValue, load: InstanceLookup) {
  const path: Selection[] = []
  const visited = new Set<string>()
  const aliases = new Set<t.Node>()
  let current: ScopedValue | undefined = input

  while (current && !aliases.has(current.value)) {
    const { source, value }: ScopedValue = current

    aliases.add(value)

    if (
      !path.length &&
      (value.type === 'CallExpression' || value.type === 'ArrayExpression')
    ) {
      return current
    }

    if (!path.length && value.type === 'AwaitExpression') {
      current = { source, value: value.argument }
      continue
    }

    current = nextValue(current, path, visited, load) ?? undefined
  }

  return undefined
}

/**
 * One guaranteed rejection prevents every fulfillment of Promise.all.
 * @param source - Scope containing the input array.
 * @param array - Literal input resolved through local or imported aliases.
 * @param load - Lookup for promises from other files.
 * @param seen - Active calls on the current path.
 * @returns Whether any element is known to reject.
 */
export function rejectedElement(
  source: t.SourceFile,
  array: t.ArrayExpression,
  load: InstanceLookup,
  seen = new Set<string>(),
) {
  return array.elements.some(
    value => value != null && rejectedPromise({ source, value }, load, seen),
  )
}

/**
 * Inspect a promise-producing call once on the active rejection path.
 * @param source - Script containing the call.
 * @param value - Promise constructor, chain link or helper call.
 * @param load - Lookup for relative module references.
 * @param seen - Active sites, identified independently of parser cache eviction.
 * @returns Whether the call has no fulfillment path.
 */
function rejectedCall(
  source: t.SourceFile,
  value: t.CallExpression,
  load: InstanceLookup,
  seen: Set<string>,
): boolean {
  const key = JSON.stringify([load.fileOf(source), value.start, value.end])

  if (seen.has(key)) {
    return false
  }

  const active = new Set(seen).add(key)
  const operation = promiseOperation(source, value)

  if (!operation) {
    return rejectsOnly({ source, value: value.callee }, load, active)
  }

  if (operation.kind === 'chain') {
    return rejectedLink(source, operation.link, load, active)
  }

  if (operation.kind === 'aggregate') {
    const input = resolveInput({ source, value: operation.value }, load)

    return (
      operation.method === 'all' &&
      input?.value.type === 'ArrayExpression' &&
      rejectedElement(input.source, input.value, load, active)
    )
  }

  return (
    operation.kind === 'reject' ||
    rejectedPromise({ source, value: operation.value }, load, active)
  )
}
