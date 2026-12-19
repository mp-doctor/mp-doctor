import type * as t from 'yuku'
import { is } from 'yuku/utils'
import { promiseOperation } from './instance-promises'

/**
 * Share the defining scope and accumulated returns across nested blocks.
 */
interface ReturnContext {
  /**
   * Scope used to distinguish native Promise calls from local bindings.
   */
  source: t.SourceFile
  /**
   * Expressions that can reach the caller.
   */
  values: t.Node[]
}

/**
 * Identify direct calls to the global Promise.reject.
 * @param source - Script containing the expression.
 * @param value - Possible rejection expression.
 * @returns Whether awaiting the expression always exits exceptionally.
 */
function explicitRejection(source: t.SourceFile, value: t.Node) {
  return (
    value.type === 'CallExpression' &&
    promiseOperation(source, value)?.kind === 'reject'
  )
}

/**
 * Awaiting a rejected promise transfers control to the nearest catch block.
 * @param source - Script containing the expression.
 * @param value - Expression evaluated before normal execution can continue.
 * @returns Whether evaluation always throws.
 */
function throwsOnAwait(source: t.SourceFile, value: t.Node) {
  return (
    value.type === 'AwaitExpression' &&
    explicitRejection(source, value.argument)
  )
}

/**
 * Whether execution can continue past a statement. Unsupported control flow
 * invalidates the entire set of possible results.
 */
type Flow = 'continue' | 'exit' | 'unknown'

/**
 * Collect only reachable returns, leaving nested function bodies untouched.
 * @param statements - Statements in execution order.
 * @param results - Return expressions collected across all reachable branches.
 * @returns Whether any path reaches the end of this block.
 */
function blockFlow(
  statements: readonly t.Node[],
  results: ReturnContext,
): Flow {
  for (const statement of statements) {
    const flow = statementFlow(statement, results)

    if (flow !== 'continue') {
      return flow
    }
  }

  return 'continue'
}

/**
 * A shared tail is reachable when either alternative completes normally.
 * @param left - Flow through the first alternative.
 * @param right - Flow through the other alternative.
 * @returns Whether execution may reach the following statement.
 */
function mergeFlow(left: Flow, right: Flow): Flow {
  if (left === 'unknown' || right === 'unknown') {
    return 'unknown'
  }

  return left === 'exit' && right === 'exit' ? 'exit' : 'continue'
}

/**
 * A finalizer that always returns or throws supersedes both earlier outcomes.
 * A conditional exit adds alternatives while preserving earlier returns on
 * the paths where the finalizer falls through.
 * @param statement - Try statement including any catch and finally blocks.
 * @param results - Normal return expressions visible outside the statement.
 * @returns Flow into the shared tail of the enclosing block.
 */
function tryFlow(statement: t.TryStatement, results: ReturnContext): Flow {
  if (statement.finalizer) {
    const final = blockFlow(statement.finalizer.body, results)

    if (final !== 'continue') {
      return final
    }
  }

  const body = blockFlow(statement.block.body, results)

  if (!statement.handler) {
    return body
  }

  // Returning a rejected promise defers rejection until after leaving the try.
  const [first] = statement.block.body

  if (
    first?.type === 'ReturnStatement' &&
    first.argument &&
    explicitRejection(results.source, first.argument)
  ) {
    return body
  }

  return mergeFlow(body, blockFlow(statement.handler.body.body, results))
}

/**
 * Check both arms of a conditional, allowing an early return before a shared tail.
 * @param statement - Conditional statement in the current function.
 * @param results - Expressions returned from either arm.
 * @returns An exit only when neither arm can reach the next statement.
 */
function conditionalFlow(
  statement: t.IfStatement,
  results: ReturnContext,
): Flow {
  const yes = statementFlow(statement.consequent, results)
  const no = statement.alternate
    ? statementFlow(statement.alternate, results)
    : 'continue'

  return mergeFlow(yes, no)
}

/**
 * A switch with a default cannot fall through if its final case exits and
 * all earlier cases either exit or continue to the next case.
 * @param statement - Switch with statically enumerable branches.
 * @param results - Returned expressions from all cases.
 * @returns Unknown for unsupported jumps, or continuation for an unmatched case.
 */
function switchFlow(
  statement: t.SwitchStatement,
  results: ReturnContext,
): Flow {
  let fallback = false
  let flow: Flow = 'continue'

  for (const branch of statement.cases) {
    fallback ||= branch.test == null
    flow = blockFlow(branch.consequent, results)

    if (flow === 'unknown') {
      return flow
    }
  }

  return fallback ? flow : 'continue'
}

/**
 * Collect a normal result unless awaiting it transfers control to a handler.
 * @param statement - Return statement in the current function.
 * @param results - Scope and normal results shared by reachable branches.
 * @returns Unknown for a bare return that produces undefined.
 */
function returnFlow(
  statement: t.ReturnStatement,
  results: ReturnContext,
): Flow {
  if (!statement.argument) {
    return 'unknown'
  }

  if (!throwsOnAwait(results.source, statement.argument)) {
    results.values.push(statement.argument)
  }

  return 'exit'
}

/**
 * Classify a single statement without evaluating conditions or user code.
 * @param statement - Statement reachable from the function entry.
 * @param results - Expressions producing normal return values.
 * @returns Throws have no normal result. Empty returns produce an unknown value.
 */
function statementFlow(statement: t.Node, results: ReturnContext): Flow {
  if (statement.type === 'ReturnStatement') {
    return returnFlow(statement, results)
  }

  if (statement.type === 'ExpressionStatement') {
    return throwsOnAwait(results.source, statement.expression)
      ? 'exit'
      : 'continue'
  }

  if (statement.type === 'ThrowStatement') {
    return 'exit'
  }

  if (statement.type === 'BlockStatement') {
    return blockFlow(statement.body, results)
  }

  if (statement.type === 'IfStatement') {
    return conditionalFlow(statement, results)
  }

  if (statement.type === 'TryStatement') {
    return tryFlow(statement, results)
  }

  if (statement.type === 'SwitchStatement') {
    return switchFlow(statement, results)
  }

  return is.oneOf(statement, [
    'EmptyStatement',
    'VariableDeclaration',
    'FunctionDeclaration',
  ])
    ? 'continue'
    : 'unknown'
}

/**
 * Collect all possible normal function results before tracing their origins.
 * @param source - Script defining the function.
 * @param fn - Resolved ordinary function or promise handler.
 * @returns An empty list for throw-only bodies, or undefined for unknown results,
 * including implicit undefined and unsupported control flow.
 */
export function functionResults(source: t.SourceFile, fn: t.Node) {
  const body = is.Function(fn) && !fn.generator ? fn.body : undefined

  if (!body) {
    return undefined
  }

  if (body.type !== 'BlockStatement') {
    return [body]
  }

  const results: t.Node[] = []

  return blockFlow(body.body, { source, values: results }) === 'exit'
    ? results
    : undefined
}
