import type * as t from 'yuku'
import type { Selection } from './instance-bindings'
import type { CallFrame, ScopedValue } from './instance-calls'
import type { InstanceLookup } from './instance-modules'
import type { Consumers } from './instance-promises'
import { guardedSelection, nextValue } from './instance-values'

/**
 * Independent selections and cycle checks for one possible callback input.
 */
export interface Trace {
  /**
   * Expression currently being resolved.
   */
  current: ScopedValue
  /**
   * Pending member and destructuring selections.
   */
  path: Selection[]
  /**
   * Export and callback identities already traversed on this branch.
   */
  visited: Set<string>
  /**
   * Whether a selected method has a fallback.
   */
  guarded: boolean
  /**
   * Active calls whose return expressions are being traced.
   */
  projection?: CallFrame | undefined
  /**
   * Promise consumers keyed by the selection awaiting their value.
   */
  consumers: Consumers
  /**
   * Stop at a proven promise producer instead of selecting a method on its result.
   */
  promiseOnly?: boolean
}

/**
 * A receiver check ends only after resolving all members of the receiver.
 * @param trace - Current branch and pending property selections.
 * @returns Whether only the promise origin remains to be checked.
 */
export function checkingPromise(trace: Trace) {
  return trace.promiseOnly === true && trace.path.length === 0
}

/**
 * Repeated returns of the same binding share all remaining work.
 * @param values - Alternatives reached under the same caller and selections.
 * @returns Distinct expressions, comparing declarations to preserve shadowing.
 */
function distinctValues(values: readonly ScopedValue[]) {
  if (values.length < 2) {
    return values
  }

  const declarations = new Set<t.Node>()

  return values.filter(({ source, value }) => {
    if (value.type !== 'Identifier') {
      return true
    }

    const id = source.bindingOf(value)?.declarations[0]

    if (!id) {
      return true
    }

    if (declarations.has(id)) {
      return false
    }

    declarations.add(id)

    return true
  })
}

/**
 * Schedule independent paths with separate selections and cycle checks.
 * @param trace - Context at the branch point.
 * @param pending - Work list shared by all branches.
 * @param values - Possible normal results in the defining script.
 * @param load - File identity lookup independent of parser cache eviction.
 * @returns True for an expanded branch or undefined for a cycle or unknown result.
 */
export function fork(
  trace: Trace,
  pending: Trace[],
  values: readonly ScopedValue[],
  load?: InstanceLookup,
) {
  const { current, visited } = trace
  const identity = JSON.stringify([
    'result',
    load?.fileOf(current.source),
    current.value.start,
    current.value.end,
  ])

  if (!values.length || visited.has(identity)) {
    return undefined
  }

  for (const value of distinctValues(values)) {
    pending.push({
      ...trace,
      current: value,
      path: [...trace.path],
      visited: new Set(visited).add(identity),
    })
  }

  return true as const
}

/**
 * Advance through aliases, selections and module references in one branch.
 * @param trace - Current state, including any pending promise consumption.
 * @param load - Resolver for local modules.
 * @returns Updated state, or undefined when a selection cannot be followed.
 */
export function advance(
  trace: Trace,
  load?: InstanceLookup,
): Trace | undefined {
  const { current, path, visited, consumers } = trace
  const key = path.at(-1)
  const imported =
    current.value.type === 'ImportExpression' && consumers.has(key)
  const fallback = path[0]?.fallback
  const next = nextValue(
    imported ? { ...current, fulfilled: true } : current,
    path,
    visited,
    load,
  )

  if (!next) {
    return undefined
  }

  return {
    ...trace,
    current: next,
    consumers: imported ? new Map(consumers).set(key, 'await') : consumers,
    guarded: trace.guarded || guardedSelection(path, next, fallback),
  }
}
