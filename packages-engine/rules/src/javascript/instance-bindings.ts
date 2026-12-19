import type * as t from 'yuku'
import { is } from 'yuku/utils'
import { literal, property } from './guards'
import type { ScopedValue } from './instance-calls'

/**
 * One property or array position selected by a binding pattern.
 */
export interface Selection {
  /**
   * Strings identify object keys and numbers identify array positions.
   */
  key: string | number
  /**
   * Adopt the selected input only after reaching the aggregate's source array.
   */
  aggregate?: 'all' | 'allSettled'
  /**
   * Initializer used only if this selection yields undefined.
   */
  fallback?: { source: t.SourceFile; value: t.Node } | undefined
}

/**
 * Read static keys from both literal objects and binding patterns.
 * @param entry - Property being declared or selected.
 * @returns The key when it can be determined without evaluating user code.
 */
export function staticKey(entry: t.Property) {
  return !entry.computed && entry.key.type === 'Identifier'
    ? entry.key.name
    : literal(entry.key)
}

/**
 * Distinguish a function's own name from a positional parameter.
 * @param source - Defining scope of the binding.
 * @param parent - Potential function or import declaration.
 * @param child - Local name or parameter pattern.
 * @returns The declaration and the parameter position, when applicable.
 */
function declaredValue(
  source: t.SourceFile,
  parent: t.Node,
  child: t.Node,
): ScopedValue | undefined {
  if (
    parent.type === 'ImportSpecifier' ||
    parent.type === 'ImportDefaultSpecifier' ||
    parent.type === 'ImportNamespaceSpecifier' ||
    (parent.type === 'FunctionDeclaration' && parent.id === child)
  ) {
    return {
      source,
      value: parent,
    }
  }

  if (is.Function(parent)) {
    const parameter = parent.params.findIndex(param => param === child)

    if (parameter >= 0) {
      return {
        source,
        value: parent,
        parameter,
      }
    }
  }

  return undefined
}

/**
 * Collect selections from the bound name outwards so the outermost is popped first.
 * @param source - Script containing the declaration.
 * @param id - Local name in the binding pattern.
 * @param path - Pending selections on the initializer.
 * @returns The scoped initializer, function declaration or callback parameter owner.
 */
function initializer(
  source: t.SourceFile,
  id: t.Node,
  path: Selection[],
): ScopedValue | undefined {
  let child: t.Node = id
  let parent = source.parentOf(child)

  while (parent) {
    const declaration = declaredValue(source, parent, child)

    if (declaration) {
      return declaration
    }

    if (parent.type === 'VariableDeclarator') {
      return parent.id === child && parent.init
        ? { source, value: parent.init }
        : undefined
    }

    let fallback: Selection['fallback']

    if (parent.type === 'AssignmentPattern' && parent.left === child) {
      const owner = source.parentOf(parent)

      if (is.Function(owner)) {
        return declaredValue(source, owner, parent)
      }

      fallback = { source, value: parent.right }
      child = parent
    }

    const pattern = bindingPattern(source, child, path, fallback)

    if (!pattern) {
      return undefined
    }

    child = pattern
    parent = source.parentOf(child)
  }

  return undefined
}

/**
 * Append the property name or array position that contains a binding.
 * @param source - Script with parent links.
 * @param child - Bound name, nested pattern or default assignment.
 * @param path - Selections in reverse order.
 * @param fallback - Default expression at this level, if present.
 * @returns The enclosing pattern for a static selection.
 */
function bindingPattern(
  source: t.SourceFile,
  child: t.Node,
  path: Selection[],
  fallback?: Selection['fallback'],
) {
  const parent = source.parentOf(child)

  if (parent?.type === 'ArrayPattern') {
    const key = parent.elements.findIndex(element => element === child)

    path.push({ key, fallback })

    return parent
  }

  if (parent?.type !== 'Property' || parent.value !== child) {
    return undefined
  }

  const key = staticKey(parent)
  const pattern = source.parentOf(parent)

  if (key == null || pattern?.type !== 'ObjectPattern') {
    return undefined
  }

  path.push({ key, fallback })

  return pattern
}

/**
 * Detect mutations that can invalidate a selected property.
 * @param source - Script containing the member access.
 * @param member - Property or array element on the selection path.
 * @returns Whether the member is assigned, updated or deleted.
 */
function mutated(source: t.SourceFile, member: t.MemberExpression) {
  const parent = source.parentOf(member)

  return (
    (parent?.type === 'AssignmentExpression' && parent.left === member) ||
    parent?.type === 'UpdateExpression' ||
    (parent?.type === 'UnaryExpression' && parent.operator === 'delete')
  )
}

/**
 * Check direct writes along the selected path before trusting a literal wrapper.
 * @param source - Script containing the reference.
 * @param node - Use of the local name.
 * @param path - Pending selections, outermost last.
 * @returns Whether a write can replace the selected value.
 */
function writesSelection(
  source: t.SourceFile,
  node: t.Node,
  path: Selection[],
) {
  let current = node

  for (let i = path.length - 1; i >= 0; i--) {
    const member = source.parentOf(current)

    if (member?.type !== 'MemberExpression' || member.object !== current) {
      return false
    }

    const key = property(member)

    if (key != null && key !== String(path[i]?.key)) {
      return false
    }

    if (mutated(source, member)) {
      return true
    }

    current = member
  }

  return false
}

/**
 * A single assignment is usable only after a standalone write in the same block.
 * Never propagate writes out of branches, loops or nested closures.
 * @param source - Lexical scope containing the assignment.
 * @param write - Written identifier inside a possibly nested pattern.
 * @param use - Alias being invoked.
 * @param path - Selections to apply to the right hand side.
 * @returns Assigned value for a dominating, unconditional write.
 */
function assigned(
  source: t.SourceFile,
  write: t.Node,
  use: t.Identifier,
  path: Selection[],
) {
  let left = write
  let pattern = bindingPattern(source, left, path)

  while (pattern) {
    left = pattern
    pattern = bindingPattern(source, left, path)
  }

  const assignment = source.parentOf(left)

  if (
    assignment?.type !== 'AssignmentExpression' ||
    assignment.operator !== '=' ||
    assignment.left !== left ||
    assignment.end > use.start
  ) {
    return undefined
  }

  const statement = source.parentOf(assignment)

  if (
    statement?.type !== 'ExpressionStatement' ||
    !sameBlock(source, statement, use)
  ) {
    return undefined
  }

  return {
    source,
    value: assignment.right,
  }
}

/**
 * Restrict propagation to a shared statement list with no intervening function.
 * @param source - Script containing both nodes.
 * @param statement - Assignment statement.
 * @param use - Read following the write.
 * @returns Whether the assignment dominates this read in the same block.
 */
function sameBlock(source: t.SourceFile, statement: t.Node, use: t.Node) {
  const block = source.parentOf(statement)

  if (!is.oneOf(block, ['BlockStatement', 'Program'])) {
    return false
  }

  let parent = source.parentOf(use)

  while (parent && parent !== block) {
    if (is.Function(parent)) {
      return false
    }

    parent = source.parentOf(parent)
  }

  return parent === block
}

/**
 * Follow a stable initializer or one dominating assignment to an empty declaration.
 * @param source - Analyzed script with lexical references.
 * @param current - Name used as an instance or method alias.
 * @param path - Selections to apply after following the alias.
 * @returns The expression that initializes this binding.
 */
export function alias(
  source: t.SourceFile,
  current: t.Identifier,
  path: Selection[],
) {
  const binding = source.bindingOf(current)

  if (
    binding?.declarations.length !== 1 ||
    binding.references.some(
      ref => path.length > 0 && writesSelection(source, ref.node, path),
    )
  ) {
    return undefined
  }

  const [id] = binding.declarations
  const writes = binding.references.filter(ref => ref.isWrite)

  if (!id) {
    return undefined
  }

  if (!writes.length) {
    return initializer(source, id, path)
  }

  const declaration = source.parentOf(id)
  const write = writes[0]

  if (
    !write ||
    writes.length !== 1 ||
    !is.VariableDeclarator(declaration) ||
    declaration.init
  ) {
    return undefined
  }

  return assigned(source, write.node, current, path)
}
