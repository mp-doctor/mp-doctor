import type * as t from 'yuku'
import { is } from 'yuku/utils'

/**
 * An expression paired with the file that defines its lexical bindings.
 */
export interface ScopedValue {
  /**
   * Script used to resolve names and relative module paths.
   */
  source: t.SourceFile
  /**
   * Promise, callback or returned expression in the script.
   */
  value: t.Node
  /**
   * Zero-based parameter position, omitted for a reference to the function itself.
   */
  parameter?: number
  /**
   * Whether a promise consumer has unwrapped a dynamic import.
   */
  fulfilled?: boolean
}

/**
 * A direct call or a promise invoking a fulfillment or rejection handler.
 */
export interface FunctionInput {
  /**
   * Caller scope for resolving arguments and relative imports.
   */
  source: t.SourceFile
  /**
   * Ordinary call expression or promise receiver.
   */
  value: t.Node
  /**
   * Only fulfillment handlers receive the resolved value of a promise.
   */
  kind: 'call' | 'promise' | 'rejection'
}

/**
 * Bind a returned expression to its own caller, including nested helper calls.
 */
export interface CallFrame {
  /**
   * Definition owning the parameters referenced by the returned expression.
   */
  handler: t.Node
  /**
   * Arguments or promise supplied at this particular call site.
   */
  input: FunctionInput
  /**
   * Enclosing invocation to resume when tracing the supplied argument.
   */
  outer?: CallFrame | undefined
  /**
   * Cycle checks to restore after leaving this function for a caller argument.
   */
  callerVisited?: ReadonlySet<string> | undefined
}

/**
 * Distinguish explicit undefined from a shadowed identifier and from null.
 * @param source - Lexical scope of the expression.
 * @param value - Selected value or fallback.
 * @returns Whether evaluating the expression yields undefined.
 */
export function isUndefined(source: t.SourceFile, value: t.Node) {
  return (
    (value.type === 'UnaryExpression' && value.operator === 'void') ||
    (value.type === 'Identifier' &&
      value.name === 'undefined' &&
      !source.bindingOf(value))
  )
}

/**
 * Verify a declaration reached directly through an export, where the local
 * identifier lookup and its write checks may have been bypassed.
 * @param target - Resolved function definition.
 * @returns Whether the function binding can be trusted at call sites.
 */
export function stableFunction(target: ScopedValue) {
  const { source, value } = target

  if (value.type !== 'FunctionDeclaration' || !value.id) {
    return true
  }

  const binding = source.bindingOf(value.id)

  return (
    binding?.declarations.length === 1 &&
    !binding.references.some(ref => ref.isWrite)
  )
}

/**
 * Read a positional default in the function's scope.
 * @param owner - Function owning the selected parameter.
 * @returns The parameter initializer, if present.
 */
export function parameterDefault(owner: ScopedValue) {
  const { source, value, parameter } = owner

  if (!is.Function(value) || parameter === undefined) {
    return undefined
  }

  const pattern = value.params[parameter]

  return pattern?.type === 'AssignmentPattern'
    ? { source, value: pattern.right }
    : undefined
}

/**
 * Find the call supplying a captured parameter, including enclosing helpers.
 * @param frame - Innermost active invocation.
 * @param owner - Function declaring the parameter.
 * @returns Its invocation, if fixed by a return expression.
 */
export function activeFrame(frame: CallFrame | undefined, owner: t.Node) {
  let current = frame

  while (current && current.handler !== owner) {
    current = current.outer
  }

  return current
}

/**
 * Select a positional argument without guessing how many positions a spread
 * fills. Defaults execute in the callee and can reference earlier parameters.
 * @param input - Ordinary function call in its lexical scope.
 * @param owner - Function defining the selected parameter.
 * @param fallback - Default expression resolved in the function scope.
 * @returns The supplied expression or the parameter's default in its defining scope.
 */
export function callArgument(
  input: FunctionInput,
  owner: ScopedValue,
  fallback: ScopedValue | undefined,
) {
  const { source, value } = input
  const { parameter } = owner

  if (
    value.type !== 'CallExpression' ||
    parameter === undefined ||
    value.arguments
      .slice(0, parameter + 1)
      .some(arg => arg.type === 'SpreadElement')
  ) {
    return undefined
  }

  const argument = value.arguments[parameter]

  if (argument && !isUndefined(source, argument)) {
    return {
      current: { source, value: argument },
      projection: undefined,
    }
  }

  if (fallback) {
    return {
      current: fallback,
      projection: { handler: owner.value, input },
    }
  }

  return undefined
}
