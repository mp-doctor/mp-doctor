import type * as t from 'yuku'
import { literal } from './guards'

/**
 * Read either spelling of a static module name.
 * @param node - Imported or exported name.
 * @returns Decoded identifier or string.
 */
export function moduleName(node: t.Node) {
  return node.type === 'Identifier' ? node.name : literal(node)
}

/**
 * Resolve the single static argument of an unshadowed CommonJS loader.
 * @param source - Importing script.
 * @param node - Possible require call.
 * @returns Static module reference, if present.
 */
function requiredScript(source: t.SourceFile, node: t.CallExpression) {
  const { callee } = node

  if (
    callee.type === 'Identifier' &&
    callee.name === 'require' &&
    !source.bindingOf(callee) &&
    node.arguments.length === 1 &&
    node.arguments[0]
  ) {
    return {
      specifier: literal(simpleValue(source, node.arguments[0])),
      name: undefined,
    }
  }

  return undefined
}

/**
 * Read a single variable initializer when its binding has no later writes.
 * @param source - Lexical scope of the use.
 * @param node - Candidate path or promise alias.
 * @returns The initializer for a direct variable binding.
 */
function stableInitializer(source: t.SourceFile, node: t.Identifier) {
  const binding = source.bindingOf(node)

  if (
    binding?.declarations.length !== 1 ||
    binding.references.some(ref => ref.isWrite)
  ) {
    return undefined
  }

  const id = binding.declarations[0]
  const parent = id && source.parentOf(id)

  if (parent?.type !== 'VariableDeclarator' || parent.id !== id) {
    return undefined
  }

  return parent.init
}

/**
 * Follow stable local variables without treating destructured properties as
 * the whole promise or path.
 * @param source - Scope containing the loading expression.
 * @param start - Promise or module path candidate.
 * @returns The initializer at the end of a simple alias chain.
 */
export function simpleValue(source: t.SourceFile, start: t.Node) {
  let node = start
  const seen = new Set<t.Node>()

  while (node.type === 'Identifier' && !seen.has(node)) {
    seen.add(node)
    const next = stableInitializer(source, node)

    if (!next) {
      break
    }

    node = next
  }

  return node
}

/**
 * Resolve imports and promise consumers without accepting shadowed loaders.
 * @param source - Script containing the reference.
 * @param node - Import binding, re-export, resolved dynamic import or factory candidate.
 * @returns A module path and optional export name.
 */
export function moduleReference(source: t.SourceFile, node: t.Node) {
  if (node.type === 'ImportExpression') {
    return {
      specifier: literal(simpleValue(source, node.source)),
      name: undefined,
    }
  }

  if (node.type === 'ExportAllDeclaration' && node.exported) {
    return {
      specifier: node.source.value,
      name: undefined,
    }
  }

  if (node.type === 'CallExpression') {
    return requiredScript(source, node)
  }

  return staticReference(source, node)
}

/**
 * Decode imports and explicit ES module re-exports.
 * @param source - Scope containing the specifier.
 * @param node - Possible import or export specifier.
 * @returns The module path and optional selected name.
 */
export function staticReference(source: t.SourceFile, node: t.Node) {
  const parent = source.parentOf(node)

  if (
    node.type === 'ExportSpecifier' &&
    parent?.type === 'ExportNamedDeclaration'
  ) {
    return {
      specifier: literal(parent.source ?? undefined),
      name: moduleName(node.local),
    }
  }

  if (parent?.type !== 'ImportDeclaration') {
    return undefined
  }

  const specifier = parent.source.value

  if (node.type === 'ImportSpecifier') {
    return {
      specifier,
      name: moduleName(node.imported),
    }
  }

  if (node.type === 'ImportDefaultSpecifier') {
    return {
      specifier,
      name: 'default',
    }
  }

  return {
    specifier,
    name: undefined,
  }
}
