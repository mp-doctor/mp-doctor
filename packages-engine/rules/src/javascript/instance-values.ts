import type * as t from 'yuku'
import { is } from 'yuku/utils'
import { property } from './guards'
import { alias, staticKey, type Selection } from './instance-bindings'
import { isUndefined, stableFunction, type ScopedValue } from './instance-calls'
import { namedValue, type InstanceLookup } from './instance-modules'
import { moduleReference } from './instance-references'

/**
 * Look up an own value in an object literal, respecting later overrides.
 * @param object - Literal containing the instance or another wrapper.
 * @param key - Static name selected by the pattern.
 * @returns The value, null for a missing key, or undefined for an uncertain lookup.
 */
function objectValue(object: t.ObjectExpression, key: string) {
  for (let i = object.properties.length - 1; i >= 0; i--) {
    const entry = object.properties[i]

    if (entry?.type !== 'Property') {
      return undefined
    }

    const name = staticKey(entry)

    // A computed key or a custom prototype can supply a different value.
    if (name == null || name === '__proto__') {
      return undefined
    }

    if (name === key) {
      return entry.kind === 'init' ? entry.value : undefined
    }
  }

  return Object.hasOwn(Object.prototype, key) ? undefined : null
}

/**
 * Select a literal value without assuming an unknown spread has a fixed length.
 * @param value - Current wrapper expression.
 * @param key - Name or array position to read.
 * @returns A node, null for an absent element, or undefined for an unknown value.
 */
export function selectedValue(value: t.Node, key: Selection['key']) {
  if (value.type === 'ObjectExpression' && typeof key === 'string') {
    return objectValue(value, key)
  }

  if (value.type !== 'ArrayExpression' || typeof key !== 'number') {
    return undefined
  }

  if (
    value.elements
      .slice(0, key + 1)
      .some(item => item?.type === 'SpreadElement')
  ) {
    return undefined
  }

  return value.elements[key] ?? null
}

/**
 * Apply the default at the level where the property or element is missing.
 * @param source - Script used to resolve the global undefined identifier.
 * @param value - Current wrapper expression.
 * @param selection - Next binding step.
 * @returns The selected expression, or undefined when its origin is uncertain.
 */
function select(source: t.SourceFile, value: t.Node, selection: Selection) {
  const item = selectedValue(value, selection.key)

  return item === null || (item && isUndefined(source, item))
    ? selection.fallback
    : item && { source, value: item }
}

/**
 * Map ES imports to the corresponding selections on a CommonJS value.
 * @param path - Remaining selections on the receiver.
 * @param name - Explicit import name, when present.
 * @param namespace - Whether the receiver is an ES module namespace.
 */
function commonSelection(
  path: Selection[],
  name: string | null | undefined,
  namespace: boolean,
) {
  if (namespace && path.at(-1)?.key === 'default') {
    path.pop()
  }

  if (name != null && name !== 'default') {
    path.push({ key: name })
  }
}

/**
 * Follow one module boundary. Namespace and require bindings consume a selection,
 * whereas named imports leave the remaining destructuring pattern intact.
 * @param dependency - Resolved script and explicit exports.
 * @param reference - Loader, import name and namespace semantics.
 * @param path - Remaining selections on the imported value.
 * @param visited - Resolved exports, independent of parser cache eviction.
 * @returns Export initializer or binding, unless cyclic or ambiguous.
 */
function exportedValue(
  dependency: NonNullable<ReturnType<InstanceLookup>>,
  reference: {
    load: InstanceLookup
    name: string | null | undefined
    namespace: boolean
  },
  path: Selection[],
  visited: Set<string>,
) {
  const { root, source, file } = dependency
  const { load, name, namespace } = reference

  if (root) {
    commonSelection(path, name, namespace)
  }

  const key = root ? null : (name ?? path.pop()?.key)
  const identity = JSON.stringify([file, key])

  if (visited.has(identity)) {
    return undefined
  }

  visited.add(identity)

  if (root) {
    return {
      source,
      value: root,
    }
  }

  return typeof key === 'string' ? namedValue(dependency, key, load) : undefined
}

/**
 * Resolve one local step, retaining the defining scope of a selected default.
 * @param source - Current lexical scope.
 * @param node - Local alias, member or container.
 * @param path - Pending selections, outermost last.
 * @returns The next expression and its source file.
 */
function localValue(source: t.SourceFile, node: t.Node, path: Selection[]) {
  // Bundlers detach imported methods from their receivers with (0, module.fn).
  if (node.type === 'SequenceExpression') {
    const value = node.expressions.at(-1)

    return value && { source, value }
  }

  if (node.type === 'Identifier') {
    return alias(source, node, path)
  }

  if (node.type === 'MemberExpression') {
    const key =
      node.computed && is.NumericLiteral(node.property)
        ? node.property.value
        : property(node)

    if (key == null) {
      return undefined
    }

    path.push({ key })

    return {
      source,
      value: node.object,
    }
  }

  const selection = path.pop()

  return selection && select(source, node, selection)
}

/**
 * Follow an explicit import or a local binding to its next expression.
 * @param current - Expression and lexical scope at the current step.
 * @param path - Pending destructuring selections.
 * @param visited - Resolved module exports on this trace.
 * @param load - Local dependency resolver.
 * @returns The next scoped value, or undefined for unknown or cyclic exports.
 */
export function nextValue(
  current: ScopedValue,
  path: Selection[],
  visited: Set<string>,
  load?: InstanceLookup,
) {
  const { source, value } = current

  if (value.type === 'ImportExpression' && current.fulfilled !== true) {
    return undefined
  }

  const ref = load && moduleReference(source, value)

  if (!load || ref?.specifier == null) {
    return localValue(source, value, path)
  }

  const dependency = load(source, ref.specifier)

  if (!dependency) {
    return undefined
  }

  return exportedValue(
    dependency,
    {
      load,
      name: ref.name,
      namespace: value.type !== 'CallExpression' && ref.name == null,
    },
    path,
    visited,
  )
}

/**
 * Resolve function declarations and expression aliases through the same static
 * module and destructuring rules used by instance receivers.
 * @param input - Handler reference in a promise chain.
 * @param load - Module lookup for the current scan.
 * @returns The defining function in its lexical scope.
 */
export function resolveFunction(input: ScopedValue, load: InstanceLookup) {
  const path: Selection[] = []
  const visited = new Set<string>()
  const seen = new Set<t.Node>()
  let current: ScopedValue | undefined = input

  while (current && !seen.has(current.value)) {
    const { value } = current

    seen.add(value)

    if (is.Function(value)) {
      return path.length ||
        current.parameter !== undefined ||
        !stableFunction(current)
        ? undefined
        : current
    }

    current = nextValue(current, path, visited, load) ?? undefined
  }

  return undefined
}

/**
 * Only a supplied method with a callable default can guard a later call.
 * @param path - Selections remaining after resolving the value.
 * @param next - Selected expression, possibly the fallback itself.
 * @param fallback - Default associated with the final method selection.
 * @returns Whether the fallback guards this branch.
 */
export function guardedSelection(
  path: Selection[],
  next: ScopedValue,
  fallback: Selection['fallback'],
) {
  return !path.length && next !== fallback && methodFallback(fallback)
}

/**
 * Treat function expressions and potential function references as method fallbacks.
 * @param expression - Default expression in the scope that declares it.
 * @returns Whether the expression can supply a replacement function.
 */
function methodFallback(expression: Selection['fallback']) {
  if (!expression) {
    return false
  }

  const { source, value: fallback } = expression

  return (
    !isUndefined(source, fallback) &&
    (fallback.type === 'Identifier' ||
      fallback.type === 'MemberExpression' ||
      fallback.type === 'ArrowFunctionExpression' ||
      fallback.type === 'FunctionExpression' ||
      fallback.type === 'CallExpression')
  )
}

/**
 * A single remaining selection identifies a host method or an instance method.
 * @param source - Lexical scope of the factory.
 * @param call - Potential factory invocation or host global.
 * @param path - Remaining selections after resolving literal containers.
 * @param guarded - Whether the final selection has a fallback function.
 * @returns The selected method and its default guard status.
 */
export function factoryResult(
  source: t.SourceFile,
  call: t.CallExpression | t.Identifier,
  path: Selection[],
  guarded: boolean,
) {
  const [method] = path

  if (path.length !== 1 || typeof method?.key !== 'string') {
    return undefined
  }

  return {
    source,
    call,
    key: method.key,
    guarded: guarded || methodFallback(method.fallback),
  }
}

/**
 * Compare source locations rather than AST identity across parser cache evictions.
 * @param first - First resolved method.
 * @param next - Method selected through another call.
 * @param load - Source file lookup for the current scan.
 * @returns Whether both paths select the same method of one factory call.
 */
export function sameOrigin(
  first: NonNullable<ReturnType<typeof factoryResult>>,
  next: NonNullable<ReturnType<typeof factoryResult>>,
  load?: InstanceLookup,
) {
  if (first.call.type === 'Identifier' && next.call.type === 'Identifier') {
    return first.key === next.key && first.call.name === next.call.name
  }

  return (
    first.call.type === next.call.type &&
    first.key === next.key &&
    first.call.start === next.call.start &&
    load?.fileOf(first.source) === load?.fileOf(next.source)
  )
}
