import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { scriptAst } from '@mp-doctor/rule-sdk/runtime'
import type { PlatformContext, RuleId } from '@mp-doctor/types'
import type * as t from 'yuku'
import { is } from 'yuku/utils'
import type { Bindings } from './bindings'
import { literal, property } from './guards'
import { requiredModule } from './scopes'

/**
 * Check whether a module exports a method. A forward reference can return a
 * function that reports the candidate conditionally in the current file.
 */
export type ExportLookup = (
  specifier: string,
  name: string,
) => boolean | ((source: RuleId, report: () => void) => void)

/**
 * Track only namespace imports and static require bindings that are never reassigned.
 * @param context - Name resolution and export lookup for this script.
 * @param receiver - Method receiver.
 * @param key - Possible prototype method name.
 * @param ctx - Active walk position of the method call.
 * @returns Whether to suppress the match, or a conditional reporter for a forward reference.
 */
export function moduleMethod(
  context: { bindings: Bindings; hasExport: ExportLookup },
  receiver: t.Node,
  key: string,
  ctx: t.WalkContext,
) {
  if (receiver.type !== 'Identifier') {
    return false
  }

  const { bindings, hasExport } = context
  const direct = bindings.direct(receiver, ctx)

  if (direct !== undefined) {
    return direct !== false && hasExport(direct, key)
  }

  const binding = bindings.model().bindingOf(receiver)

  if (
    binding?.declarations.length !== 1 ||
    binding.references.some(ref => ref.isWrite)
  ) {
    return false
  }

  const [id] = binding.declarations
  const declaration = id && bindings.source.parentOf(id)

  if (is.ImportNamespaceSpecifier(declaration)) {
    return true
  }

  if (!is.VariableDeclarator(declaration)) {
    return false
  }

  return exportsMethod(declaration, bindings, key, hasExport)
}

/**
 * Verify the loader in the declaration's scope even when the call is nested.
 * @param declaration - Original variable declaration.
 * @param bindings - Shared semantic model.
 * @param key - Requested module member.
 * @param hasExport - Dependency lookup for this file.
 * @returns Whether this is a CommonJS export or a pending lookup.
 */
function exportsMethod(
  declaration: t.VariableDeclarator,
  bindings: Bindings,
  key: string,
  hasExport: ExportLookup,
) {
  const module = requiredModule(declaration)

  return (
    !!module &&
    !bindings.source.bindingOf(module.callee) &&
    hasExport(module.specifier, key)
  )
}

/**
 * Recognize both exports and module.exports in CommonJS.
 * @param node - Assignment target object or first argument to a property definition.
 * @returns Whether the node is the module exports object.
 */
function exportObject(node?: t.Node) {
  return (
    (node?.type === 'Identifier' && node.name === 'exports') ||
    (node?.type === 'MemberExpression' &&
      node.object.type === 'Identifier' &&
      node.object.name === 'module' &&
      property(node) === 'exports')
  )
}

/**
 * Extract export names from direct assignments and bundler-generated getters.
 * @param node - Top-level expression.
 * @returns Statically known export name.
 */
function exportedName(node: t.Expression) {
  if (
    node.type === 'AssignmentExpression' &&
    node.left.type === 'MemberExpression' &&
    exportObject(node.left.object)
  ) {
    return property(node.left)
  }

  if (
    node.type === 'CallExpression' &&
    node.callee.type === 'MemberExpression' &&
    node.callee.object.type === 'Identifier' &&
    node.callee.object.name === 'Object' &&
    property(node.callee) === 'defineProperty' &&
    exportObject(node.arguments[0])
  ) {
    return literal(node.arguments[1])
  }

  return undefined
}

/**
 * Inspect only the module's top level. Minified builds often combine exports in comma expressions.
 * @param program - Syntax tree of the dependency script.
 * @param keys - Restrict the index to names queried by the analyzer.
 * @returns Confirmed CommonJS export names.
 */
function exportedNames(program: t.Program, keys?: ReadonlySet<string>) {
  const names = new Set<string>()

  function collect(expr: t.Expression) {
    const name = exportedName(expr)

    if (name != null && (!keys || keys.has(name))) {
      names.add(name)
    }
  }

  for (const node of program.body) {
    if (node.type !== 'ExpressionStatement') {
      continue
    }

    const expr = node.expression

    if (expr.type === 'SequenceExpression') {
      for (const item of expr.expressions) {
        collect(item)
      }
    } else {
      collect(expr)
    }
  }

  return names
}

/**
 * Resolve targets only when a module member shares a prototype method name and index each target file at most once.
 * @param source - Validated build directory or a function that reads project files by relative path.
 * @returns A function that checks whether a resolved local script explicitly exports a given name.
 * @example
 * ```typescript
 * import { exportIndex } from '@mp-doctor/rules/analyzers'
 * const hasExport = exportIndex('build')
 * hasExport('utils.js', 'at')
 * ```
 */
export function exportIndex(source: string | ((file: string) => string)) {
  const read =
    typeof source === 'string'
      ? (file: string) => readFileSync(join(source, file), 'utf8')
      : source

  return createExportIndex(file => {
    const code = read(file)

    try {
      return scriptAst(code)
    } catch {
      return undefined
    }
  }).hasExport
}

/**
 * Limit normalized dependency text used as lookup keys, in UTF-16 code units.
 */
const MAX_COMPARISON_CODE_UNITS = 64 * 1024

/**
 * Bound the number of content keys even for very small modules.
 */
const MAX_COMPARISON_ENTRIES = 64

/**
 * Keep export names by path. Identical dependencies can share their export
 * names, while file visitors still receive separate syntax trees.
 * @param parseScript - Read and parse dependency scripts. The main scan reports syntax errors.
 * @param read - Session reader that keeps the normalized text until the file scan.
 * @param keys - Prototype method names for shared rules. Standalone lookups accept any name.
 * @returns Functions for recording script exports and looking up methods by name.
 */
export function createExportIndex(
  parseScript: (filename: string) => t.SourceFile | undefined,
  read?: (filename: string) => string,
  keys?: ReadonlySet<string>,
) {
  const cache = new Map<string, Set<string>>()
  const bySource = new Map<string, Set<string>>()
  let length = 0

  function record(file: string, ast: t.SourceFile) {
    if (!cache.has(file)) {
      cache.set(file, exportedNames(ast.program, keys))
    }
  }

  function dependencyNames(file: string) {
    const code = read?.(file)
    const reusable =
      code !== undefined && code.length <= MAX_COMPARISON_CODE_UNITS
    const known = reusable ? bySource.get(code) : undefined

    if (known) {
      return known
    }

    const ast = parseScript(file)
    const names = ast ? exportedNames(ast.program, keys) : new Set<string>()

    if (reusable) {
      // Evict only the text keys. Previously resolved paths keep their export sets.
      if (
        length + code.length > MAX_COMPARISON_CODE_UNITS ||
        bySource.size >= MAX_COMPARISON_ENTRIES
      ) {
        bySource.clear()
        length = 0
      }

      bySource.set(code, names)
      length += code.length
    }

    return names
  }

  function hasExport(file: string | undefined, key: string) {
    if (file === undefined || !/\.[cm]?js$/i.test(file)) {
      return false
    }

    let names = cache.get(file)

    if (!names) {
      names = dependencyNames(file)
      cache.set(file, names)
    }

    return names.has(key)
  }

  return {
    record,
    hasExport,
    lookup: exportLookup(cache, hasExport),
  }
}

/**
 * Resolve known exports immediately and check forward references after the
 * selected dependencies have been visited. Never retain the caller's syntax tree.
 * @param cache - Names recorded during normal visits and explicit lookups.
 * @param hasExport - Fallback for excluded files and synchronous observers.
 * @returns Lookup that can conditionally report a prototype method.
 */
function exportLookup(
  cache: ReadonlyMap<string, Set<string>>,
  hasExport: (file: string | undefined, key: string) => boolean,
) {
  return (
    file: string | undefined,
    key: string,
    defer?: PlatformContext['deferScript'],
  ) => {
    if (
      !defer ||
      file === undefined ||
      !/\.[cm]?js$/i.test(file) ||
      cache.has(file)
    ) {
      return hasExport(file, key)
    }

    // A failed parse leaves no exports. Only the file and key survive the callback.
    const missing = () => cache.get(file)?.has(key) !== true

    return (source: RuleId, report: () => void) => {
      if (!defer(source, file, missing, report) && !hasExport(file, key)) {
        report()
      }
    }
  }
}
