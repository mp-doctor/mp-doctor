import type * as t from 'yuku'
import type { Selection } from './instance-bindings'
import { isUndefined } from './instance-calls'
import type { InstanceLookup } from './instance-modules'
import type { promiseOperation } from './instance-promises'
import { rejectedElement, rejectedPromise } from './instance-rejections'
import { fork, type Trace } from './instance-traces'
import { guardedSelection, selectedValue } from './instance-values'

/**
 * Retain the output position across aliases, function arguments and imports.
 * The input array itself is synchronous even when its elements are promises.
 * @param trace - Consumed aggregate with pending output selections.
 * @param pending - Work list shared with other possible results.
 * @param load - Resolver for the input's dependencies.
 * @param operation - Native array combinator and its iterable argument.
 * @returns A scheduled array trace or undefined for a dynamic position.
 */
export function expandAggregate(
  trace: Trace,
  pending: Trace[],
  load: InstanceLookup,
  operation: Extract<
    ReturnType<typeof promiseOperation>,
    { kind: 'aggregate' }
  >,
) {
  const path = [...trace.path]
  const index = path.pop()
  const key = Number(index?.key)

  if (
    !index ||
    !Number.isSafeInteger(key) ||
    key < 0 ||
    String(key) !== String(index.key)
  ) {
    return undefined
  }

  const consumers = new Map(trace.consumers)

  consumers.delete(index)
  path.push({ ...index, key, aggregate: operation.method })

  return fork(
    { ...trace, path, consumers },
    pending,
    [{ source: trace.current.source, value: operation.value }],
    load,
  )
}

/**
 * Adopt exactly one element and leave promises inside its properties intact.
 * Settled records expose a fulfillment only through their value field.
 * @param trace - Array literal reached with a pending aggregate position.
 * @param pending - Remaining alternatives for this method reference.
 * @param load - Resolver for element origins and known rejections.
 * @param array - Literal containing the original inputs.
 * @returns False for ordinary arrays, true for scheduled or rejected paths, or undefined for unknown output.
 */
export function expandArray(
  trace: Trace,
  pending: Trace[],
  load: InstanceLookup,
  array: t.ArrayExpression,
) {
  const { current, path } = trace
  const index = path.at(-1)
  const fallback = path[0]?.fallback

  if (!index?.aggregate) {
    return false as const
  }

  if (
    index.aggregate === 'all' &&
    rejectedElement(current.source, array, load)
  ) {
    return true as const
  }

  path.pop()
  const result = adoptElement(trace, array, load, index)

  if (!result) {
    return undefined
  }

  const { next, consumers } = result
  const guarded = trace.guarded || guardedSelection(path, next, fallback)

  return fork({ ...trace, guarded, consumers }, pending, [next], load)
}

/**
 * A settled record exists even for holes and rejected inputs. Only an
 * out-of-range index can use the default for the whole record.
 * @param trace - Remaining selections after consuming the array position.
 * @param array - Source array whose positions match the output order.
 * @param load - Lookup for explicit rejections.
 * @param index - Selected position, including its default and aggregate kind.
 * @returns An adopted element or an unwrapped destructuring default.
 */
function adoptElement(
  trace: Trace,
  array: t.ArrayExpression,
  load: InstanceLookup,
  index: Selection,
) {
  const {
    path,
    consumers,
    current: { source },
  } = trace
  const value = selectedValue(array, index.key)

  if (value === undefined) {
    return undefined
  }

  const field = outputField(array, index, path)

  if (!field) {
    return undefined
  }

  if (
    value === null ||
    isUndefined(source, value) ||
    (field !== index && rejectedPromise({ source, value }, load))
  ) {
    return field.fallback && { next: field.fallback, consumers }
  }

  const key = path.at(-1)

  if (consumers.get(key) === 'then') {
    return undefined
  }

  return {
    next: { source, value },
    consumers: new Map(consumers).set(key, 'await' as const),
  }
}

/**
 * Match the selected output with its destructuring default. For an existing
 * settled record only the value field can supply the fulfilled instance.
 * @param array - Inputs with known positions through the selected index.
 * @param index - Aggregate position in the result.
 * @param path - Remaining selections, with the next field last.
 * @returns The applicable selection, or undefined for a non-value field.
 */
function outputField(
  array: t.ArrayExpression,
  index: Selection,
  path: Selection[],
) {
  if (
    index.aggregate !== 'allSettled' ||
    Number(index.key) >= array.elements.length
  ) {
    return index
  }

  const field = path.pop()

  return field?.key === 'value' ? field : undefined
}
