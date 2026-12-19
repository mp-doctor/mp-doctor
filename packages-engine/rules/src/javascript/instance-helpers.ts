import type * as t from 'yuku'
import { is } from 'yuku/utils'
import { property } from './guards'
import { alias, type Selection } from './instance-bindings'
import { moduleReference } from './instance-references'
import { selectedValue } from './instance-values'

/**
 * Identify esbuild's enumerable property copier by its local binding and body.
 * @param value - Stable helper initializer.
 * @returns Whether the helper loops over source keys and returns the target.
 */
function spreadValues(value: t.Node) {
  if (
    value.type !== 'ArrowFunctionExpression' ||
    value.body.type !== 'BlockStatement'
  ) {
    return false
  }

  const [target, input] = value.params
  const loop = value.body.body[0]
  const end = value.body.body.at(-1)

  if (
    !is.Identifier(target) ||
    !is.Identifier(input) ||
    !is.ForInStatement(loop) ||
    !is.ReturnStatement(end)
  ) {
    return false
  }

  return (
    is.Identifier(end.argument) &&
    end.argument.name === target.name &&
    validSymbolLoop(value.body.body, input, target) &&
    copiesInput(loop, input, target)
  )
}

/**
 * Check esbuild's fallback source and conditional copy loop.
 * @param loop - First loop in the helper.
 * @param input - Source parameter.
 * @param target - Destination parameter.
 * @returns Whether the loop copies each input key to the target.
 */
function copiesInput(
  loop: t.ForInStatement,
  input: t.Identifier,
  target: t.Identifier,
) {
  const right = loop.right

  if (
    right.type !== 'LogicalExpression' ||
    right.operator !== '||' ||
    !is.Identifier(right.left) ||
    right.left.name !== input.name
  ) {
    return false
  }

  return copiesKey(loop, input, target)
}

/**
 * Match the optional symbol loop between the string key loop and the return.
 * @param statements - Helper body, including the first loop and final return.
 * @param input - Source parameter passed to the symbol enumerator.
 * @param target - Destination parameter.
 * @returns Whether the middle of the helper is empty or copies enumerated symbols.
 */
function validSymbolLoop(
  statements: t.BlockStatement['body'],
  input: t.Identifier,
  target: t.Identifier,
) {
  if (statements.length === 2) {
    return true
  }

  const node = statements[1]

  if (statements.length !== 3 || !is.IfStatement(node) || node.alternate) {
    return false
  }

  const loop = node.consequent

  return (
    is.ForOfStatement(loop) &&
    is.CallExpression(loop.right) &&
    is.Identifier(loop.right.arguments[0]) &&
    loop.right.arguments[0].name === input.name &&
    copiesKey(loop, input, target)
  )
}

/**
 * Verify that the helper reads and writes the key bound by this loop.
 * @param loop - Property or symbol loop.
 * @param input - Source parameter.
 * @param target - Destination parameter.
 * @returns Whether the write copies the current key.
 */
function copiesKey(
  loop: t.ForInStatement | t.ForOfStatement,
  input: t.Identifier,
  target: t.Identifier,
) {
  const call = copyCall(loop)
  const key =
    loop.left.type === 'VariableDeclaration'
      ? loop.left.declarations[0]?.id
      : loop.left

  return (
    is.Identifier(key) &&
    is.CallExpression(call) &&
    copiesProperty(call, input, target, key.name)
  )
}

/**
 * Unwrap the conditional write in a bundled property loop.
 * @param loop - Loop over enumerable source keys.
 * @returns Candidate property writer, if the loop contains one expression.
 */
function copyCall(loop: t.ForInStatement | t.ForOfStatement) {
  const body =
    loop.body.type === 'BlockStatement' && loop.body.body.length === 1
      ? loop.body.body[0]
      : loop.body

  if (!body || (body.type === 'IfStatement' && body.alternate)) {
    return undefined
  }

  const statement = body.type === 'IfStatement' ? body.consequent : body

  if (statement.type !== 'ExpressionStatement') {
    return undefined
  }

  const expression = statement.expression

  return expression.type === 'LogicalExpression' && expression.operator === '&&'
    ? expression.right
    : expression
}

/**
 * Verify the argument order used by esbuild's property writer after minification.
 * @param call - Conditional write inside a for-in loop.
 * @param input - Source parameter.
 * @param target - Destination parameter.
 * @param iterationKey - Name assigned by the for-in loop.
 * @returns Whether the write has the form put(target, key, input[key]).
 */
function copiesProperty(
  call: t.CallExpression,
  input: t.Identifier,
  target: t.Identifier,
  iterationKey: string,
) {
  const [object, key, value] = call.arguments

  return (
    is.Identifier(object) &&
    object.name === target.name &&
    is.Identifier(key) &&
    key.name === iterationKey &&
    is.MemberExpression(value) &&
    value.computed &&
    is.Identifier(value.object) &&
    value.object.name === input.name &&
    is.Identifier(value.property) &&
    value.property.name === key.name
  )
}

/**
 * Match imported Babel and SWC helpers by package path, including renamed imports.
 * @param source - Calling script.
 * @param node - Helper callee after detaching the receiver.
 * @returns Whether a known helper copies enumerable own properties.
 */
function copier(source: t.SourceFile, node: t.Node): boolean {
  if (node.type === 'SequenceExpression') {
    const last = node.expressions.at(-1)

    return !!last && copier(source, last)
  }

  if (node.type === 'MemberExpression') {
    return memberCopier(source, node)
  }

  if (node.type !== 'Identifier') {
    return false
  }

  return namedCopier(source, node)
}

/**
 * Accept native Object.assign and CommonJS selections from known helper modules.
 * @param source - Calling scope.
 * @param node - Member access on a local import or global Object.
 * @returns Whether the receiver and selected export match the helper.
 */
function memberCopier(source: t.SourceFile, node: t.MemberExpression) {
  const key = property(node)

  if (!is.Identifier(node.object)) {
    return false
  }

  if (key === 'assign') {
    return node.object.name === 'Object' && !source.bindingOf(node.object)
  }

  if (key !== '_' && key !== 'default') {
    return false
  }

  return importedCopier(source, node.object, key)
}

/**
 * Confirm a CommonJS namespace has no writes to the selected helper.
 * @param source - Calling scope.
 * @param object - Namespace bound to a require call.
 * @param key - Helper export name.
 * @returns Whether the import supplies the requested copier.
 */
function importedCopier(
  source: t.SourceFile,
  object: t.Identifier,
  key: string,
) {
  const path: Selection[] = [{ key }]
  const value = alias(source, object, path)?.value
  const ref = value && moduleReference(source, value)

  return (
    path.length === 1 &&
    !!ref &&
    ref.name == null &&
    helperImport(ref.specifier, key)
  )
}

/**
 * Read a helper binding without assuming that its spelling guarantees its behavior.
 * @param source - Defining script.
 * @param node - Local import or helper identifier.
 * @returns Whether the binding identifies a supported spread operation.
 */
function namedCopier(source: t.SourceFile, node: t.Identifier) {
  const path: Selection[] = []
  const value = alias(source, node, path)?.value

  if (!value || path.length) {
    return false
  }

  if (spreadValues(value)) {
    return true
  }

  const ref = moduleReference(source, value)

  return !!ref && helperImport(ref.specifier, ref.name)
}

/**
 * Reject unrelated exports or similarly named local functions.
 * @param specifier - Static module path.
 * @param name - Selected export or absent for CommonJS.
 * @returns Whether this export provides object spread semantics.
 */
function helperImport(
  specifier: string | null | undefined,
  name: string | null | undefined,
) {
  if (specifier == null) {
    return false
  }

  return (
    ((name === 'default' || name == null) &&
      /^@babel\/runtime\/helpers\/(?:esm\/)?(?:extends|objectSpread2?)(?:\.js)?$/.test(
        specifier,
      )) ||
    (name === '_' &&
      /^@swc\/helpers\/_\/_(?:extends|object_spread2?)$/.test(specifier))
  )
}

/**
 * Select the last literal supplying a spread property without executing helpers.
 * @param source - Helper invocation scope.
 * @param call - Potential object construction.
 * @param key - Pending property selection.
 * @returns Literal supplying the property, or undefined for uncertain overrides.
 */
export function copiedObject(
  source: t.SourceFile,
  call: t.CallExpression,
  key?: string | number,
) {
  if (
    typeof key !== 'string' ||
    call.arguments[0]?.type !== 'ObjectExpression' ||
    !copier(source, call.callee)
  ) {
    return undefined
  }

  for (const item of call.arguments.toReversed()) {
    if (item.type !== 'ObjectExpression') {
      return undefined
    }

    if (selectedValue(item, key) !== null) {
      return item
    }
  }

  return undefined
}
