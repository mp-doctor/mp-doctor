import type * as t from 'yuku'
import { is } from 'yuku/utils'

/**
 * Read only static strings to avoid executing the code under analysis.
 * @param node - Argument or computed property.
 * @returns Static text, or undefined for dynamic values.
 */
export function literal(node?: t.Node) {
  if (is.StringLiteral(node)) {
    return node.value
  }

  if (node?.type === 'TemplateLiteral' && !node.expressions.length) {
    return node.quasis[0]?.value.cooked
  }

  return undefined
}

/**
 * Recognize member access with a statically known name.
 * @param node - Member access expression.
 * @returns Member name.
 */
export function property(node: t.MemberExpression) {
  const key = node.property

  if (
    node.computed &&
    key.type === 'BinaryExpression' &&
    key.operator === '+' &&
    is.StringLiteral(key.left) &&
    is.StringLiteral(key.right)
  ) {
    return key.left.value + key.right.value
  }

  return !node.computed && node.property.type === 'Identifier'
    ? node.property.name
    : literal(node.property)
}

/**
 * Resolve static member chains and arguments to host capability checks.
 * @param node - Conditional expression.
 * @returns Capability name, or undefined for dynamic member names.
 */
export function reference(node: t.Node): string | undefined {
  if (node.type === 'ChainExpression') {
    return reference(node.expression)
  }

  if (node.type === 'Identifier') {
    return node.name
  }

  if (node.type === 'MemberExpression') {
    const obj = reference(node.object)
    const key = property(node)

    if (obj !== undefined && key != null) {
      return `${obj}.${key}`
    }
  }

  if (node.type === 'CallExpression') {
    const callee = reference(node.callee)
    const key = literal(node.arguments[0])

    if (callee !== undefined && key != null) {
      return `${callee}(${key})`
    }
  }

  return undefined
}

/**
 * Resolve lexical bindings only for comparisons that can name a shadowed global.
 */
interface Guard {
  /**
   * Local alias, qualified feature name or capability probe.
   */
  name: string
  /**
   * Lazily analyzed script containing the use and its enclosing branches.
   */
  model: () => t.SourceFile
}

/**
 * Recognize literal comparison operands including a minified undefined value.
 * @param node - Potential constant operand.
 * @returns Whether the other operand should be checked as the feature.
 */
function comparisonValue(node: t.Node) {
  return (
    is.oneOf(node, ['Literal', 'TemplateLiteral']) ||
    (node.type === 'Identifier' && node.name === 'undefined') ||
    (node.type === 'UnaryExpression' && node.operator === 'void')
  )
}

/**
 * Check whether a feature comparison rules out a missing capability on the specified branch.
 * @param node - Binary comparison.
 * @param guard - Required capability.
 * @param truth - Condition value required to enter the current branch.
 * @returns Whether a guard protects this branch.
 */
function comparison(node: t.BinaryExpression, guard: Guard, truth: boolean) {
  const { left, right, operator } = node
  const [test, expected] = comparisonValue(left) ? [right, left] : [left, right]

  if (test.type === 'UnaryExpression' && test.operator === 'typeof') {
    return (
      reference(test.argument) === guard.name &&
      typeComparison(node, test, literal(expected), truth)
    )
  }

  if (reference(test) !== guard.name) {
    return false
  }

  if (missingValue(expected, guard)) {
    return featureComparison(test, undefined, operator, truth)
  }

  if (expected.type !== 'Literal') {
    return false
  }

  return featureComparison(test, expected.value, operator, truth)
}

/**
 * A parameter or local variable named undefined may hold any value.
 * @param node - Operand compared with the feature.
 * @param guard - Scope of the capability check.
 * @returns Whether this operand always evaluates to undefined.
 */
function missingValue(node: t.Node, guard: Guard) {
  return (
    (node.type === 'UnaryExpression' && node.operator === 'void') ||
    (node.type === 'Identifier' &&
      node.name === 'undefined' &&
      !guard.model().bindingOf(node))
  )
}

/**
 * Distinguish a boolean host probe from a direct feature reference.
 * @param test - Expression matching the required capability.
 * @param value - Literal compared with the feature or probe.
 * @param operator - Binary comparison operator.
 * @param truth - Condition value required by the active branch.
 * @returns Whether the branch requires a successful probe or a present feature.
 */
function featureComparison(
  test: t.Node,
  value: unknown,
  operator: string,
  truth: boolean,
) {
  if (test.type === 'CallExpression') {
    // A capability probe can return false even when its result is non-null.
    return (
      typeof value === 'boolean' &&
      ['==', '===', '!=', '!=='].includes(operator) &&
      truth === (operator.startsWith('=') === value)
    )
  }

  if (value === undefined) {
    return (
      ['==', '===', '!=', '!=='].includes(operator) &&
      truth === operator.startsWith('!')
    )
  }

  // Only loose null comparisons also exclude undefined.
  return (
    value === null &&
    (operator === '==' || operator === '!=') &&
    truth === (operator === '!=')
  )
}

/**
 * Match explicit type names and minified typeof comparisons in either operand order.
 * @param node - Original comparison.
 * @param test - Operand containing the typeof expression.
 * @param type - Static string on the opposite side.
 * @param truth - Condition value required by the active branch.
 * @returns Whether the branch excludes undefined.
 */
function typeComparison(
  node: t.BinaryExpression,
  test: t.UnaryExpression,
  type: string | undefined | null,
  truth: boolean,
) {
  const { operator } = node

  if (operator === '<' || operator === '>') {
    // Only "undefined" sorts after "u" among typeof results.
    const defined = test === node.left ? operator === '<' : operator === '>'

    return type === 'u' && truth === defined
  }

  if (!['==', '===', '!=', '!=='].includes(operator)) {
    return false
  }

  const equal = truth === operator.startsWith('=')

  return equal ? type === 'function' || type === 'object' : type === 'undefined'
}

/**
 * The condition's truth value determines which parts of a short-circuit expression must hold.
 * @param node - Conditional expression.
 * @param guard - Capability name and lexical scope.
 * @param truth - Condition value required to enter this branch.
 * @returns Whether the condition establishes that the capability exists.
 */
function checks(node: t.Node, guard: Guard, truth: boolean): boolean {
  if (node.type === 'UnaryExpression' && node.operator === '!') {
    return checks(node.argument, guard, !truth)
  }

  if (node.type === 'LogicalExpression' && node.operator !== '??') {
    return logicalCheck(node, guard, truth)
  }

  if (node.type === 'SequenceExpression') {
    const last = node.expressions.at(-1)

    return !!last && checks(last, guard, truth)
  }

  if (node.type === 'ConditionalExpression') {
    return conditionalCheck(node, guard, truth)
  }

  if (node.type === 'BinaryExpression') {
    return comparison(node, guard, truth)
  }

  return truth && reference(node) === guard.name
}

/**
 * Evaluate only the operands required by the short-circuit operator.
 * @param node - Logical condition.
 * @param guard - Feature to verify.
 * @param truth - Required result.
 * @returns Whether all possible paths establish the guard.
 */
function logicalCheck(
  node: t.LogicalExpression,
  guard: Guard,
  truth: boolean,
): boolean {
  // When && is true or || is false, both operands have the required value. Otherwise, both paths must be guarded.
  const left = checks(node.left, guard, truth)

  return (node.operator === '&&') === truth
    ? left || checks(node.right, guard, truth)
    : left && checks(node.right, guard, truth)
}

/**
 * Both ways of producing the requested truth value must establish the capability.
 * @param node - Conditional used as a guard.
 * @param guard - Capability under test.
 * @param truth - Value required to reach the use.
 * @returns Whether every reachable arm guards the call.
 */
function conditionalCheck(
  node: t.ConditionalExpression,
  guard: Guard,
  truth: boolean,
) {
  const safe = (arm: t.Node, branch: boolean) =>
    (arm.type === 'Literal' && Boolean(arm.value) !== truth) ||
    checks(node.test, guard, branch) ||
    checks(arm, guard, truth)

  return safe(node.consequent, true) && safe(node.alternate, false)
}

/**
 * Find the preceding statement in a source-ordered block.
 * @param body - Statements in the enclosing block.
 * @param child - Statement containing the capability use.
 * @returns Previous statement, if present.
 */
function previousStatement(body: readonly t.Node[], child: t.Node) {
  // Avoid scanning every earlier statement for each match in a large bundle.
  let low = 0
  let high = body.length

  while (low < high) {
    const mid = (low + high) >>> 1

    if ((body[mid]?.start ?? Infinity) < child.start) {
      low = mid + 1
    } else {
      high = mid
    }
  }

  // Only cross inert declarations. Calls and writes can invalidate the guard.
  while (low > 0) {
    const item = body[--low]

    if (
      item?.type !== 'VariableDeclaration' ||
      !item.declarations.every(
        declaration =>
          declaration.id.type === 'Identifier' &&
          declaration.init?.type === 'Literal',
      )
    ) {
      return item
    }
  }

  return undefined
}

/**
 * Recognize blocks whose every branch transfers control away from the next statement.
 * @param branch - Statement executed for a failed feature check.
 * @returns Whether the current path ends unconditionally.
 */
function exits(branch: t.Node | null | undefined): boolean {
  if (branch?.type === 'BlockStatement') {
    return exits(branch.body.at(-1))
  }

  if (branch?.type === 'IfStatement') {
    return exits(branch.consequent) && exits(branch.alternate)
  }

  return is.oneOf(branch, [
    'ReturnStatement',
    'ThrowStatement',
    'ContinueStatement',
    'BreakStatement',
  ])
}

/**
 * Handle a terminating branch on either side of an availability test.
 * @param previous - Last relevant statement before the use.
 * @param guard - Required capability.
 * @returns Whether reaching the use requires a successful guard.
 */
function earlyExit(previous: t.Node | undefined, guard: Guard) {
  if (previous?.type !== 'IfStatement') {
    return false
  }

  return (
    (exits(previous.consequent) &&
      !previous.alternate &&
      checks(previous.test, guard, false)) ||
    (exits(previous.alternate) &&
      (previous.consequent.type === 'EmptyStatement' ||
        (previous.consequent.type === 'BlockStatement' &&
          !previous.consequent.body.length)) &&
      checks(previous.test, guard, true))
  )
}

/**
 * Inspect the executed branch up to the nearest function boundary.
 * @param node - Usage site.
 * @param context - Active walk position for the usage site.
 * @param guard - Global variable, static member, or receiver method.
 * @returns Whether a valid capability guard was found.
 */
function guardedBranch(node: t.Node, context: t.WalkContext, guard: Guard) {
  let child = node

  for (const parent of context.ancestors().toReversed()) {
    if (is.Function(parent)) {
      break
    }

    if (is.oneOf(parent, ['BlockStatement', 'Program', 'StaticBlock'])) {
      if (earlyExit(previousStatement(parent.body, child), guard)) {
        return true
      }
    } else if (branchGuard(parent, child, guard)) {
      return true
    }

    child = parent
  }

  return false
}

/**
 * Test the active branch of an if statement, ternary, or logical expression.
 * @param parent - Potential conditional expression or statement.
 * @param child - Branch containing the use.
 * @param guard - Capability required by the branch.
 * @returns Whether the condition guarantees the capability is present.
 */
function branchGuard(parent: t.Node, child: t.Node, guard: Guard) {
  if (is.oneOf(parent, ['IfStatement', 'ConditionalExpression'])) {
    return (
      (child === parent.consequent || child === parent.alternate) &&
      checks(parent.test, guard, child === parent.consequent)
    )
  }

  return (
    parent.type === 'LogicalExpression' &&
    child === parent.right &&
    parent.operator !== '??' &&
    checks(parent.left, guard, parent.operator === '&&')
  )
}

/**
 * Match the local name, canonical API or platform probe against the active branch.
 * @param node - Usage expression.
 * @param context - Walk position of the use.
 * @param model - Resolve lexical bindings lazily for explicit undefined checks.
 * @param names - Candidate checks, omitting unavailable aliases and probes.
 * @returns Whether the use is optional or guarded by a matching check.
 */
export function isGuarded(
  node: t.Node,
  context: t.WalkContext,
  model: Guard['model'],
  ...names: (string | undefined)[]
) {
  if (node.type === 'CallExpression' && node.optional) {
    return true
  }

  return names.some(
    name => name !== undefined && guardedBranch(node, context, { name, model }),
  )
}
