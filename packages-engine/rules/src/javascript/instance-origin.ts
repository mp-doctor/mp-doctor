import type * as t from 'yuku'
import { is } from 'yuku/utils'
import { expandAggregate, expandArray } from './instance-aggregates'
import type { Selection } from './instance-bindings'
import { functionInputs } from './instance-callbacks'
import {
  callArgument,
  type FunctionInput,
  type ScopedValue,
  activeFrame,
  parameterDefault,
} from './instance-calls'
import { copiedObject } from './instance-helpers'
import type { InstanceLookup } from './instance-modules'
import {
  promiseOperation,
  type Consumers,
  type PromiseLink,
} from './instance-promises'
import { moduleReference } from './instance-references'
import { rejectsOnly, rejectedPromise } from './instance-rejections'
import { functionResults } from './instance-returns'
import { advance, checkingPromise, fork, type Trace } from './instance-traces'
import {
  factoryResult,
  guardedSelection,
  resolveFunction,
  sameOrigin,
} from './instance-values'

/**
 * Resolve the selected argument or unwrap a promise's fulfillment value.
 * @param input - A call or promise in the caller's lexical scope.
 * @param trace - Current parameter or await expression and its outer consumers.
 * @param fallback - Default value of a positional parameter.
 * @returns The scoped expression and any new invocation context.
 */
function suppliedValue(
  input: FunctionInput,
  trace: Trace,
  fallback: ScopedValue | undefined,
) {
  const owner = trace.current

  if (input.kind === 'call') {
    return callArgument(input, owner, fallback)
  }

  // Rejection reasons are independent of the fulfilled instance.
  if (input.kind === 'rejection') {
    return undefined
  }

  // Both await and fulfillment handlers already receive the adopted value.
  // A second then at the same selection cannot consume the original promise.
  if (trace.consumers.get(trace.path.at(-1)) === 'then') {
    return undefined
  }

  // A fulfillment handler receives only the resolved value.
  return owner.parameter === undefined || owner.parameter === 0
    ? {
        current: { source: input.source, value: input.value },
        projection: undefined,
      }
    : undefined
}

/**
 * A specific return fixes the caller. Inside a shared function every use
 * must agree on the selected method.
 * @param trace - Parameter and its enclosing calls.
 * @param load - Lookup for imported functions.
 * @returns Candidate inputs and the context to restore after substitution.
 */
function inputContext(trace: Trace, load: InstanceLookup) {
  const { current, visited, projection } = trace
  const frame = activeFrame(projection, current.value)

  return {
    inputs: frame
      ? [frame.input]
      : (functionInputs(current, load, resolveFunction) ?? []),
    outer: frame ? frame.outer : projection,
    // A nested invocation may revisit the wrapper's internal call sites.
    callerVisited: frame?.callerVisited ?? visited,
  }
}

/**
 * Await also accepts synchronous values, whereas then requires a promise.
 * @param trace - Selections still pending at the consumer.
 * @param input - Invocation supplying the current value.
 * @returns The consumers to apply while resolving this input.
 */
function inputConsumers(trace: Trace, input: FunctionInput): Consumers {
  if (input.kind === 'call') {
    return trace.consumers
  }

  const kind = trace.current.value.type === 'AwaitExpression' ? 'await' : 'then'

  return new Map(trace.consumers).set(trace.path.at(-1), kind)
}

/**
 * Fork a parameter trace for each call unless a return value fixes the caller.
 * @param trace - State immediately before resolving the parameter or await.
 * @param pending - Branches awaiting a factory lookup.
 * @param load - Module resolver for the current scan.
 * @returns True if all inputs were resolved, otherwise undefined.
 */
function expandInputs(trace: Trace, pending: Trace[], load: InstanceLookup) {
  const { current, path, visited, guarded } = trace
  const { inputs, outer, callerVisited } = inputContext(trace, load)
  const fallback = parameterDefault(current)

  if (!inputs.length) {
    return undefined
  }

  for (const input of inputs) {
    const identity = JSON.stringify([
      input.kind,
      load.fileOf(input.source),
      input.value.start,
      input.value.end,
      current.parameter,
    ])

    if (visited.has(identity)) {
      return undefined
    }

    const result = suppliedValue(input, trace, fallback)

    if (!result) {
      return undefined
    }

    pending.push({
      ...trace,
      consumers: inputConsumers(trace, input),
      current: result.current,
      projection: result.projection ? { ...result.projection, outer } : outer,
      path: [...path],
      visited: new Set(callerVisited).add(identity),
      guarded: guarded || guardedSelection(path, result.current, fallback),
    })
  }

  return true as const
}

/**
 * Async calls and promise handlers adopt returned promises, including those
 * passed through a synchronous helper or a conditional expression.
 * @param trace - Consumer state at the invocation.
 * @param asynchronous - Whether the function is async.
 * @param input - Direct call, fulfillment or rejection.
 * @returns Consumers to apply to each normal return.
 */
function returnConsumers(
  trace: Trace,
  asynchronous: boolean,
  input: FunctionInput,
): Consumers {
  return asynchronous || input.kind !== 'call'
    ? new Map(trace.consumers).set(trace.path.at(-1), 'await' as const)
    : trace.consumers
}

/**
 * A throwing async function still supplies a promise, even without a value.
 * @param trace - Current consumer and selections.
 * @param value - Candidate function definition.
 * @returns Whether the promise origin itself satisfies the receiver check.
 */
function asyncReceiver(trace: Trace, value: t.Node) {
  return (
    checkingPromise(trace) &&
    is.Function(value) &&
    value.async &&
    !value.generator
  )
}

/**
 * Distinguish a synchronous throw before chaining from a promise rejection.
 * @param trace - Current consumer.
 * @param input - Invocation being traced.
 * @param asynchronous - Whether the function is async.
 * @returns Whether the throw prevents the promise chain from starting.
 */
function invalidReceiver(
  trace: Trace,
  input: FunctionInput,
  asynchronous: boolean,
) {
  return (
    !asynchronous &&
    input.kind === 'call' &&
    trace.consumers.get(trace.path.at(-1)) === 'then'
  )
}

/**
 * Trace a direct return or a promise handler under its own arguments.
 * @param trace - Context of the call.
 * @param pending - Remaining branches to investigate.
 * @param load - Resolver for the caller and callee.
 * @param invocation - Function and the actual arguments or promise receiver.
 * @returns True when the return paths are scheduled.
 */
function enterFunction(
  trace: Trace,
  pending: Trace[],
  load: InstanceLookup,
  invocation: { target: ScopedValue; input: FunctionInput },
) {
  const { target, input } = invocation
  const { value, source } = target
  const key = trace.path.at(-1)

  if (!is.Function(value) || (value.async && !trace.consumers.has(key))) {
    return undefined
  }

  if (asyncReceiver(trace, value)) {
    return true as const
  }

  const results = functionResults(source, value)

  if (!results) {
    return undefined
  }

  // Throw-only paths contribute no normal value to a surrounding recovery.
  if (!results.length) {
    // Synchronous exceptions from a direct call cannot be caught by chaining
    // catch on its nonexistent result. Promise handlers convert throws to rejections.
    return invalidReceiver(trace, input, value.async)
      ? undefined
      : (true as const)
  }

  return fork(
    {
      ...trace,
      consumers: returnConsumers(trace, value.async, input),
      projection: {
        handler: value,
        input,
        outer: trace.projection,
        callerVisited: trace.visited,
      },
    },
    pending,
    results.map(result => ({
      source,
      value: result,
    })),
    load,
  )
}

/**
 * Schedule a handler using its own scope and the appropriate input channel.
 * @param trace - Consumed promise chain.
 * @param pending - Remaining paths.
 * @param load - Resolver for callbacks and return values.
 * @param branch - Handler and receiver for this outcome.
 * @returns Whether the handler has a statically traceable completion.
 */
function enterHandler(
  trace: Trace,
  pending: Trace[],
  load: InstanceLookup,
  branch: { handler: t.Node; input: FunctionInput },
) {
  const target = resolveFunction(
    { source: trace.current.source, value: branch.handler },
    load,
  )

  return (
    target &&
    enterFunction(trace, pending, load, { target, input: branch.input })
  )
}

/**
 * Merge recovered values with the original success path. The second then
 * handler only catches rejections of the receiver, never its sibling's errors.
 * @param trace - Call at the current consumer.
 * @param pending - Work list shared by both outcomes.
 * @param load - Module resolver.
 * @param link - Statically positioned callbacks and the preceding promise.
 * @returns True when every possible outcome was scheduled or rejected.
 */
function expandChain(
  trace: Trace,
  pending: Trace[],
  load: InstanceLookup,
  link: PromiseLink,
) {
  const { source } = trace.current
  const receiver = { source, value: link.receiver }

  if (checkingPromise(trace)) {
    return fork(trace, pending, [receiver], load)
  }

  if (
    link.rejected &&
    !enterHandler(trace, pending, load, {
      handler: link.rejected,
      input: { ...receiver, kind: 'rejection' },
    })
  ) {
    return undefined
  }

  const failedCleanup =
    link.finalizer !== undefined &&
    rejectsOnly({ source, value: link.finalizer }, load)

  if (!link.fulfilled && !failedCleanup) {
    const consumers = new Map(trace.consumers).set(
      trace.path.at(-1),
      'then' as const,
    )

    return fork({ ...trace, consumers }, pending, [receiver], load)
  }

  // Handlers may ignore their input, so validate the receiver independently.
  const check = {
    ...trace,
    promiseOnly: true,
    path: [],
    consumers: new Map<Selection | undefined, 'then'>([[undefined, 'then']]),
  }

  if (!fork(check, pending, [receiver], load)) {
    return undefined
  }

  if (!link.fulfilled || rejectedPromise(receiver, load)) {
    return true as const
  }

  return enterHandler(trace, pending, load, {
    handler: link.fulfilled,
    input: { ...receiver, kind: 'promise' },
  })
}

/**
 * A rejected promise has no normal result. Resolve adopts its argument.
 * @param trace - Consumed promise.
 * @param pending - Remaining trace branches.
 * @param load - Resolver for functions in the chain.
 * @param operation - Native operation decoded at the consumer.
 * @returns Whether all normal results can be traced.
 */
function expandPromise(
  trace: Trace,
  pending: Trace[],
  load: InstanceLookup,
  operation: NonNullable<ReturnType<typeof promiseOperation>>,
) {
  if (operation.kind === 'chain') {
    return expandChain(trace, pending, load, operation.link)
  }

  if (operation.kind === 'reject' || checkingPromise(trace)) {
    return true as const
  }

  if (operation.kind === 'aggregate') {
    return expandAggregate(trace, pending, load, operation)
  }

  const consumers = new Map(trace.consumers).set(
    trace.path.at(-1),
    'await' as const,
  )

  const values =
    operation.kind === 'choice' ? operation.value.elements : [operation.value]
  const alternatives: ScopedValue[] = []

  for (const value of values) {
    if (!value || value.type === 'SpreadElement') {
      return undefined
    }

    alternatives.push({ source: trace.current.source, value })
  }

  return fork({ ...trace, consumers }, pending, alternatives, load)
}

/**
 * Resolve a consumed promise, an ordinary call, or a host instance factory.
 * @param trace - State at the invocation.
 * @param pending - Work list for the returned expressions.
 * @param load - Module lookup in the current scan.
 * @returns A split, a factory result, or undefined for unresolved calls.
 */
function expandReturn(trace: Trace, pending: Trace[], load?: InstanceLookup) {
  const { source, value } = trace.current

  if (value.type !== 'CallExpression') {
    return undefined
  }

  const object = copiedObject(source, value, trace.path.at(-1)?.key)

  if (object) {
    return fork(trace, pending, [{ source, value: object }], load)
  }

  if (load && trace.consumers.has(trace.path.at(-1))) {
    const operation = promiseOperation(source, value)

    if (operation) {
      return expandPromise(trace, pending, load, operation)
    }
  }

  const target = load && resolveFunction({ source, value: value.callee }, load)

  if (load && target) {
    return enterFunction(trace, pending, load, {
      target,
      input: { source, value, kind: 'call' },
    })
  }

  return selectedMethod(trace, value)
}

/**
 * A dynamic import establishes the promise origin before namespace selection.
 * @param trace - Receiver branch currently under validation.
 * @returns Whether no additional module selection is needed.
 */
function verifiedImport(trace: Trace) {
  return (
    trace.current.value.type === 'ImportExpression' && checkingPromise(trace)
  )
}

/**
 * A bare global can be awaited but cannot itself establish a native Promise chain.
 * @param trace - Pending selections and promise requirements.
 * @param value - Unbound global or potential host factory call.
 * @returns Selected global method for later validation by the active adapter.
 */
function selectedMethod(trace: Trace, value: t.Identifier | t.CallExpression) {
  if (
    trace.promiseOnly === true ||
    trace.consumers.values().some(kind => kind === 'then')
  ) {
    return undefined
  }

  return factoryResult(trace.current.source, value, trace.path, trace.guarded)
}

/**
 * Follow one branch until a factory is reached or a call adds another branch.
 * @param trace - Mutable state for the current branch.
 * @param pending - Remaining branches in the search.
 * @param load - Resolve a dependency relative to its importer.
 * @returns A factory result, true for a split, or undefined for an unknown origin.
 */
function traceBranch(trace: Trace, pending: Trace[], load?: InstanceLookup) {
  const seen = new Set<t.Node>()
  let state: Trace | undefined = trace

  while (state && !seen.has(state.current.value)) {
    const { value } = state.current

    seen.add(value)

    if (verifiedImport(state)) {
      return true
    }

    if (value.type === 'Identifier' && !state.current.source.bindingOf(value)) {
      return selectedMethod(state, value)
    }

    const expanded = expandExpression(state, pending, load)

    if (expanded !== false) {
      return expanded
    }

    state = advance(state, load)
  }

  return undefined
}

/**
 * Trace all paths to one host method or a single factory and method.
 * @param source - Analyzed script containing the reference.
 * @param start - Instance receiver or extracted method.
 * @param load - Resolve a dependency relative to its importer.
 * @returns A unique origin if every branch resolves and agrees.
 */
export function instanceOrigin(
  source: t.SourceFile,
  start: t.Node,
  load?: InstanceLookup,
) {
  const pending: Trace[] = [
    {
      current: { source, value: start },
      path: [],
      visited: new Set(),
      guarded: false,
      consumers: new Map(),
    },
  ]
  let result: ReturnType<typeof factoryResult>

  for (const trace of pending) {
    const next = traceBranch(trace, pending, load)

    if (next === undefined) {
      return undefined
    }

    if (next === true) {
      continue
    }

    if (result && !sameOrigin(result, next, load)) {
      return undefined
    }

    result = { ...next, guarded: next.guarded && (result?.guarded ?? true) }
  }

  return result
}

/**
 * Schedule branches that need their own argument, selection or consumer state.
 * @param state - Current expression and remaining selections.
 * @param pending - Work list for independent alternatives.
 * @param load - Lookup for resolving calls across modules.
 * @returns False for a linear step, undefined for an unresolved branch.
 */
function expandExpression(
  state: Trace,
  pending: Trace[],
  load?: InstanceLookup,
) {
  const { source, value } = state.current

  if (load && value.type === 'ArrayExpression') {
    return expandArray(state, pending, load, value)
  }

  // All paths must agree on the host method or factory origin.
  if (is.oneOf(value, ['LogicalExpression', 'ConditionalExpression'])) {
    const alternatives =
      value.type === 'LogicalExpression'
        ? [value.left, value.right]
        : [value.consequent, value.alternate]

    return fork(
      state,
      pending,
      alternatives.map(item => ({
        source,
        value: item,
      })),
      load,
    )
  }

  if (
    value.type === 'AwaitExpression' ||
    state.current.parameter !== undefined
  ) {
    return load && expandInputs(state, pending, load)
  }

  if (value.type === 'CallExpression' && !moduleReference(source, value)) {
    return expandReturn(state, pending, load)
  }

  return false as const
}
