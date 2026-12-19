import { walk } from 'yuku'
import type * as t from 'yuku'
import { is } from 'yuku/utils'
import { property } from './guards'
import type { FunctionInput, ScopedValue } from './instance-calls'
import type { InstanceLookup } from './instance-modules'

/**
 * Resolve a static function reference without following runtime parameters.
 */
type ResolveCallback = (
  input: ScopedValue,
  load: InstanceLookup,
) => ScopedValue | undefined

/**
 * Use source offsets because the parser can evict and recreate a dependency.
 * @param input - Callback declaration or expression.
 * @param load - Scan-local module lookup.
 * @returns Stable identity across import aliases and re-exports.
 */
function callbackKey(input: ScopedValue, load: InstanceLookup) {
  return JSON.stringify([load.fileOf(input.source), input.value.start])
}

/**
 * Classify direct invocations and the first handler of then.
 * @param source - Script containing the reference.
 * @param call - Call using this function.
 * @param node - Callee or callback reference.
 * @returns The argument source, or undefined for an unknown use.
 */
function functionInput(
  source: t.SourceFile,
  call: t.CallExpression,
  node: t.Node,
): FunctionInput | undefined {
  if (call.callee === node) {
    return {
      source,
      value: call,
      kind: 'call',
    }
  }

  if (
    call.arguments[0] === node &&
    call.callee.type === 'MemberExpression' &&
    property(call.callee) === 'then'
  ) {
    return {
      source,
      value: call.callee.object,
      kind: 'promise',
    }
  }

  return undefined
}

/**
 * Index imported function calls and promise handlers once. Local uses are checked from lexical bindings.
 * @param source - Potential importer.
 * @param load - Lookup shared by all files in this scan.
 * @param resolve - Resolve a handler to its definition.
 */
function indexImporter(
  source: t.SourceFile,
  load: InstanceLookup,
  resolve: ResolveCallback,
) {
  function record(call: t.CallExpression, node: t.Node) {
    if (
      node.type !== 'Identifier' &&
      node.type !== 'MemberExpression' &&
      node.type !== 'SequenceExpression' &&
      node.type !== 'CallExpression'
    ) {
      return
    }

    const target = resolve({ source, value: node }, load)

    if (!target || load.fileOf(target.source) === load.fileOf(source)) {
      return
    }

    const input = functionInput(source, call, node)
    const key = callbackKey(target, load)
    // An empty group marks an incompatible use without retaining the caller AST.
    const uses = load.callbacks.get(key)

    if (!input) {
      load.callbacks.set(key, [])
    } else if (!uses) {
      load.callbacks.set(key, [input])
    } else if (uses.length) {
      uses.push(input)
    }
  }

  walk(source.program, {
    CallExpression(call) {
      record(call, call.callee)

      for (const arg of call.arguments) {
        record(call, arg)
      }
    },
  })
}

/**
 * Recognize a callback selected by a bundler's comma expression.
 * @param parent - Expression containing the reference.
 * @param node - Local callback reference.
 * @returns Whether the parent passes the callback through unchanged.
 */
function detached(
  parent: t.Node | null | undefined,
  node: t.Node,
): parent is t.SequenceExpression {
  return (
    parent?.type === 'SequenceExpression' && parent.expressions.at(-1) === node
  )
}

/**
 * Follow every stable local alias and distinguish exports from unknown uses.
 * @param input - Function whose parameter is being traced.
 * @returns Local argument sources and whether importers must also be checked.
 */
function localUses(input: ScopedValue) {
  const { source, value } = input
  const pending = [value]
  const seen = new Set<t.Node>()
  const inputs: FunctionInput[] = []
  let exported = false

  for (const node of pending) {
    if (seen.has(node)) {
      continue
    }

    seen.add(node)
    const parent = source.parentOf(node)

    if (detached(parent, node)) {
      pending.push(parent)
      continue
    }

    if (parent?.type === 'CallExpression') {
      const use = functionInput(source, parent, node)

      if (!use) {
        return undefined
      }

      inputs.push(use)
      continue
    }

    const alias = callbackAlias(source, node)

    if (!alias) {
      return undefined
    }

    exported ||= alias.exported

    for (const ref of alias.references) {
      pending.push(ref.node)
    }
  }

  return {
    inputs,
    exported,
  }
}

/**
 * Collect all reads of a stable callback declaration or alias.
 * @param source - Script containing the declaration.
 * @param node - Callback expression or reference.
 * @returns Its references and export status, unless the binding can change.
 */
function callbackAlias(source: t.SourceFile, node: t.Node) {
  const declaration =
    node.type === 'FunctionDeclaration' ? node : source.parentOf(node)

  if (
    !is.FunctionDeclaration(declaration) &&
    !is.VariableDeclarator(declaration)
  ) {
    return exportUse(declaration)
      ? { exported: true, references: [] }
      : undefined
  }

  const exported = exportedCallback(source, declaration)
  const id = declaration.id

  if (!id) {
    return {
      exported,
      references: [],
    }
  }

  if (id.type !== 'Identifier') {
    return undefined
  }

  const binding = source.bindingOf(id)

  if (
    binding?.declarations.length !== 1 ||
    binding.references.some(ref => ref.isWrite)
  ) {
    return undefined
  }

  return {
    exported,
    references: binding.references,
  }
}

/**
 * Recognize direct export expressions, including CommonJS property assignments.
 * @param parent - Owner of a function or alias reference.
 * @returns Whether the function can be reached from another module.
 */
function exportUse(parent: t.Node | null | undefined) {
  return (
    parent?.type === 'ExportSpecifier' ||
    parent?.type === 'ExportDefaultDeclaration' ||
    parent?.type === 'AssignmentExpression' ||
    parent?.type === 'Property'
  )
}

/**
 * Combine local and imported calls to the same function definition.
 * @param input - Function parameter owner or await expression.
 * @param load - Scan-local lookup.
 * @param resolve - Static callback resolver.
 * @returns All known inputs, or undefined for an ambiguous use.
 */
export function functionInputs(
  input: ScopedValue,
  load: InstanceLookup,
  resolve: ResolveCallback,
): FunctionInput[] | undefined {
  const { source, value } = input

  if (value.type === 'AwaitExpression') {
    return [{ source, value: value.argument, kind: 'promise' }]
  }

  if (!is.Function(value) || value.generator) {
    return undefined
  }

  const uses = localUses(input)

  if (uses?.exported !== true) {
    return uses?.inputs
  }

  const index = load.indexCallers(script =>
    indexImporter(script, load, resolve),
  )
  const imported = index.get(callbackKey(input, load))

  return imported && imported.length > 0
    ? [...uses.inputs, ...imported]
    : undefined
}

/**
 * Exported callbacks can receive arguments from callers outside this file.
 * @param source - Script containing the declaration.
 * @param declaration - Function or variable declarator.
 * @returns Whether the enclosing statement directly exports the callback.
 */
function exportedCallback(source: t.SourceFile, declaration: t.Node) {
  const owner = source.parentOf(declaration)
  const statement =
    owner?.type === 'VariableDeclaration' ? source.parentOf(owner) : owner

  return (
    statement?.type === 'ExportNamedDeclaration' ||
    statement?.type === 'ExportDefaultDeclaration'
  )
}
