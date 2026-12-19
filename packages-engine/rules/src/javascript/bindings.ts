import type { Identifier, Node, SourceFile, WalkContext } from 'yuku'
import { is } from 'yuku/utils'
import { STATIC_RECEIVERS, GLOBAL_NAMES } from './features'
import { lexicalScopes, singleImport } from './scopes'

/**
 * Files already analyzed by the shared traversal, including retries after a failed visitor.
 */
const analyzed = new WeakSet<SourceFile>()

/**
 * Keep scope resolution lazy and reuse the original nodes for all semantic queries.
 * @param source - Parsed file shared by script hooks and rule visitors.
 * @param host - Platform global, if any.
 * @returns File-local lookups for global names and module receivers.
 */
export function createScriptBindings(source: SourceFile, host?: string) {
  // Each traversal starts with the same lexical checks, even when a previous
  // visit of identical code needed the semantic model partway through the file.
  let ready = false
  let scopes: ReturnType<typeof lexicalScopes> | undefined
  let escaped: boolean | undefined

  function model() {
    if (!ready) {
      if (!analyzed.has(source)) {
        source.reanalyze()
        analyzed.add(source)
      }

      ready = true
      scopes = undefined
    }

    return source
  }

  function index() {
    scopes ??= lexicalScopes(source.program, GLOBAL_NAMES, host)

    return scopes
  }

  function plainSource() {
    escaped ??= source.source.includes('\\u')

    return !escaped
  }

  function local(node: Identifier, ctx: WalkContext) {
    if (ready) {
      return !!source.bindingOf(node)
    }

    const { name, start, end } = node
    const code = source.source

    // An unescaped name occurring only at this use cannot also be declared.
    if (
      !scopes &&
      plainSource() &&
      code.indexOf(name) === start &&
      code.indexOf(name, end) < 0
    ) {
      return false
    }

    return index().local(name, ctx) ?? !!model().bindingOf(node)
  }

  function direct(node: Identifier, ctx: WalkContext) {
    if (ready) {
      return undefined
    }

    const target =
      !scopes && plainSource() ? singleImport(source, node) : undefined

    return target ?? index().direct(node.name, ctx)
  }

  return {
    source,
    local,
    direct,
    model,
  }
}

/**
 * Shared lookups for one JavaScript traversal.
 */
export type Bindings = ReturnType<typeof createScriptBindings>

/**
 * Recognize expression positions and exclude declaration names and fixed keys.
 * @param node - Identifier matching a built-in name.
 * @param parent - Immediate parent of the identifier.
 * @returns Whether this is a read, or undefined for ambiguous patterns.
 */
function readPosition(node: Identifier, parent: Node | null) {
  if (is.MemberExpression(parent)) {
    return parent.computed || parent.object === node
  }

  if (is.Property(parent) && parent.key === node) {
    return parent.computed
  }

  if (is.Function(parent)) {
    return parent.body === node
  }

  if (is.VariableDeclarator(parent)) {
    return parent.init === node
  }

  if (
    is.oneOf(parent, [
      'UnaryExpression',
      'CallExpression',
      'NewExpression',
      'ExpressionStatement',
      'ArrayExpression',
      'ReturnStatement',
      'ConditionalExpression',
      'LogicalExpression',
      'BinaryExpression',
      'SequenceExpression',
      'TemplateLiteral',
    ])
  ) {
    return true
  }

  return undefined
}

/**
 * Check lexical owners first and ask Yuku for reference kinds only when needed.
 * @param node - Identifier matching a built-in name.
 * @param ctx - Walk position of the identifier.
 * @param bindings - File-local name resolution.
 * @returns Whether the identifier reads a global API.
 */
export function globalRead(
  node: Identifier,
  ctx: WalkContext,
  bindings: Bindings,
) {
  const parent = ctx.parent
  const read = readPosition(node, parent)

  if (read === false || bindings.local(node, ctx)) {
    return false
  }

  if (read === true) {
    return true
  }

  // Destructuring targets and direct assignments write a name without using
  // its API. Preserve reports for updates and loop variables.
  const ref = bindings.model().referenceOf(node)

  return (
    !!ref &&
    !ref.binding &&
    (!ref.isWrite ||
      is.oneOf(parent, [
        'UpdateExpression',
        'ForOfStatement',
        'ForInStatement',
      ]))
  )
}

/**
 * Narrow literal and constructor receivers before falling back to method names.
 * @param obj - Receiver of a potential prototype method.
 * @param ctx - Call site for lexical scope checks.
 * @param bindings - Script-local name resolution.
 * @returns The known constructor, null for excluded receivers, or undefined for unknown types.
 */
export function receiverType(obj: Node, ctx: WalkContext, bindings: Bindings) {
  if (is.StringLiteral(obj) || obj.type === 'TemplateLiteral') {
    return 'String'
  }

  if (obj.type === 'ArrayExpression') {
    return 'Array'
  }

  if (obj.type === 'NewExpression' && obj.callee.type === 'Identifier') {
    const { callee } = obj

    if (STATIC_RECEIVERS.has(callee.name)) {
      return bindings.local(callee, ctx) ? null : callee.name
    }
  }

  return obj.type === 'ObjectExpression' || obj.type === 'Literal'
    ? null
    : undefined
}
