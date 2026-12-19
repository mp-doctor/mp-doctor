import { syncResult } from '@mp-doctor/rule-sdk/runtime'
import type { PlatformContext, PlatformHooks } from '@mp-doctor/types'
import { walk } from 'yuku'
import type * as t from 'yuku'
import { createScriptBindings } from './bindings'
import { property } from './guards'
import type { FunctionInput } from './instance-calls'
import { moduleName, staticReference } from './instance-references'
import { pattern } from './scopes'

/**
 * Identify the original CommonJS export object in its lexical scope.
 * @param source - Analyzed dependency.
 * @param node - Assignment target or its receiver.
 * @returns Whether the expression names the global module's exports.
 */
function moduleExports(source: t.SourceFile, node: t.Node) {
  return (
    node.type === 'MemberExpression' &&
    property(node) === 'exports' &&
    node.object.type === 'Identifier' &&
    node.object.name === 'module' &&
    !source.bindingOf(node.object)
  )
}

/**
 * Determine which CommonJS export a write can replace.
 * @param source - Dependency containing the write.
 * @param left - Target of an assignment, update or deletion.
 * @returns A property name, null for the whole module, or false for unrelated writes.
 */
function exportTarget(source: t.SourceFile, left: t.Node) {
  if (left.type !== 'MemberExpression') {
    return false
  }

  if (moduleExports(source, left)) {
    return null
  }

  const obj = left.object

  if (
    moduleExports(source, obj) ||
    (obj.type === 'Identifier' &&
      obj.name === 'exports' &&
      !source.bindingOf(obj))
  ) {
    return property(left) ?? undefined
  }

  return false
}

/**
 * Only unconditional top-level assignments have a stable exported value.
 * @param source - Module containing the assignment.
 * @param node - Potential export assignment.
 * @returns The assigned expression, including assignments in comma sequences.
 */
function directValue(source: t.SourceFile, node: t.AssignmentExpression) {
  let parent = source.parentOf(node)

  if (parent?.type === 'SequenceExpression') {
    parent = source.parentOf(parent)
  }

  return parent?.type === 'ExpressionStatement' &&
    source.parentOf(parent) === source.program &&
    node.operator === '='
    ? node.right
    : undefined
}

/**
 * Reserve explicit names even when a function or class hides a star export.
 * @param declaration - Declaration attached to an export statement.
 * @param record - Store each bound identifier in the module index.
 */
function declaredNames(
  declaration: t.ExportNamedDeclaration['declaration'],
  record: (name: string, value: t.Node) => void,
) {
  if (declaration?.type === 'VariableDeclaration') {
    for (const item of declaration.declarations) {
      pattern(item.id, item, (name, _, id) => record(name, id))
    }
  }

  if (
    declaration?.type === 'FunctionDeclaration' ||
    declaration?.type === 'ClassDeclaration'
  ) {
    if (declaration.id) {
      record(declaration.id.name, declaration)
    }
  }
}

/**
 * Record explicit ES exports, preserving the binding node for destructuring.
 * @param source - Module whose statements are indexed.
 * @param stars - Sources that forward all non-default names.
 * @param record - Associate each export name with its local binding or re-export.
 */
function namedExports(
  source: t.SourceFile,
  stars: string[],
  record: (name: string | null | undefined, value: t.Node) => void,
) {
  for (const node of source.program.body) {
    if (node.type === 'ExportAllDeclaration') {
      if (node.exported) {
        record(moduleName(node.exported), node)
      } else {
        stars.push(node.source.value)
      }
    }

    if (node.type === 'ExportDefaultDeclaration') {
      record('default', node.declaration)
    }

    if (node.type !== 'ExportNamedDeclaration') {
      continue
    }

    declaredNames(node.declaration, record)

    for (const spec of node.specifiers) {
      record(moduleName(spec.exported), node.source ? spec : spec.local)
    }
  }
}

/**
 * Index explicit exports and reject ambiguous CommonJS writes.
 * @param source - Dependency with lexical bindings.
 * @returns Named bindings and the optional whole CommonJS value.
 */
function indexModule(source: t.SourceFile) {
  const names = new Map<string, t.Node | undefined>()
  const roots: (t.Node | undefined)[] = []

  function record(name: string | null | undefined, value: t.Node | undefined) {
    if (name == null) {
      // A dynamic property write can replace any named export.
      roots.push(name === null ? value : undefined)
    } else {
      names.set(name, names.has(name) ? undefined : value)
    }
  }

  function write(left: t.Node, assignment?: t.AssignmentExpression) {
    const key = exportTarget(source, left)

    if (key !== false) {
      record(key, assignment && directValue(source, assignment))
    }
  }

  const stars: string[] = []

  namedExports(source, stars, record)
  walk(source.program, {
    AssignmentExpression(node) {
      write(node.left, node)
    },
    UpdateExpression(node) {
      write(node.argument)
    },
    UnaryExpression(node) {
      if (node.operator === 'delete') {
        write(node.argument)
      }
    },
  })

  if (
    roots.length &&
    (roots.length !== 1 || !roots[0] || names.size || stars.length)
  ) {
    return undefined
  }

  return {
    stars,
    root: roots[0],
    names,
  }
}

/**
 * Scan possible function importers only when an exported parameter is traced.
 * @param project - Files available to the current scan.
 * @param parse - Session parser for candidate importers.
 * @param files - Paths for resolving dependencies relative to each script.
 * @returns A lazy index shared across all function definitions in this scan.
 */
function callerIndex(
  project: PlatformContext,
  parse: NonNullable<PlatformContext['parseScript']>,
  files: WeakMap<t.SourceFile, string>,
) {
  const callbacks = new Map<string, FunctionInput[]>()
  let indexed = false

  function indexCallers(visit: (source: t.SourceFile) => void) {
    // A new importer can change the parameter origin without changing any
    // existing dependency, even when the index was built for another file.
    project.skipFileCache?.()

    if (!indexed) {
      indexed = true

      for (const file of project.files) {
        if (
          !/\.[cm]?js$/i.test(file) ||
          !/import|require|\\u/.test(project.read(file))
        ) {
          continue
        }

        const source = parse(file)

        if (source) {
          files.set(source, file)
          visit(createScriptBindings(source).model())
        }
      }
    }

    return callbacks
  }

  return {
    callbacks,
    indexCallers,
  }
}

/**
 * Resolve local scripts relative to each importing file. Keep indexes alive only
 * while the shared parser retains their trees.
 * @param project - Indexed files and the session parser for callback importers.
 * @param resolve - Platform resolver for indexed project files.
 * @returns A lookup scoped to the file currently being visited.
 */
export function instanceModules(
  project: PlatformContext,
  resolve: PlatformHooks['resolve'],
) {
  const { parseScript: parse } = project

  if (!parse || !resolve) {
    return undefined
  }

  const indexes = new WeakMap<t.SourceFile, ReturnType<typeof indexModule>>()

  const files = new WeakMap<t.SourceFile, string>()
  const callers = callerIndex(project, parse, files)

  return (filename: string, ast: t.SourceFile) => {
    files.set(ast, filename)

    const load = (from: t.SourceFile, specifier: string) => {
      const importer = files.get(from)

      if (importer === undefined || !/^(?:\.|\/)/.test(specifier)) {
        return undefined
      }

      const file = syncResult(
        resolve(importer, specifier),
        `Instance dependency in ${importer}`,
      )

      if (file === undefined || !/\.[cm]?js$/i.test(file)) {
        return undefined
      }

      const source = file === filename ? ast : parse(file)

      if (!source) {
        return undefined
      }

      files.set(source, file)

      if (!indexes.has(source)) {
        indexes.set(source, indexModule(createScriptBindings(source).model()))
      }

      const index = indexes.get(source)

      return index && { file, source, ...index }
    }

    return Object.assign(load, {
      ...callers,
      fileOf: (source: t.SourceFile) => files.get(source),
    })
  }
}

/**
 * Load a dependency from the lexical source of an import or require call.
 */
export type InstanceLookup = ReturnType<
  NonNullable<ReturnType<typeof instanceModules>>
>

/**
 * A module with its export index and defining scope.
 */
type Dependency = NonNullable<ReturnType<InstanceLookup>>

/**
 * Collect potential sources of a non-default name across star exports.
 * @param dependency - Module without an explicit binding for the requested name.
 * @param name - Requested export name.
 * @param load - Resolver relative to the declaring file.
 * @returns Candidate modules, or undefined if any source is unknown.
 */
function starSources(
  dependency: Dependency,
  name: string,
  load: InstanceLookup,
) {
  const { source, stars } = dependency
  const edges: { dependency: Dependency; name: string }[] = []

  // Only explicit exports can forward a default binding.
  for (const specifier of name === 'default' ? [] : stars) {
    const target = load(source, specifier)

    if (!target || target.root) {
      return undefined
    }

    edges.push({ dependency: target, name })
  }

  return edges
}

/**
 * Normalize both direct re-exports and local exports of imported bindings.
 * @param source - Module that forwards the name.
 * @param value - Explicit export recorded by the module index.
 * @returns The upstream name and path for a named or default import.
 */
function forwardedBinding(source: t.SourceFile, value: t.Node) {
  if (value.type === 'ExportSpecifier') {
    return staticReference(source, value)
  }

  // Only an export list preserves the imported binding. A default expression
  // captures its current value and can be a distinct export.
  if (
    value.type !== 'Identifier' ||
    source.parentOf(value)?.type !== 'ExportSpecifier'
  ) {
    return undefined
  }

  const binding = source.bindingOf(value)
  const id = binding?.declarations[0]

  if (
    !id ||
    binding.declarations.length !== 1 ||
    binding.references.some(ref => ref.isWrite)
  ) {
    return undefined
  }

  const spec = source.parentOf(id)

  return spec && staticReference(source, spec)
}

/**
 * Expand a single export without consuming any nested receiver selections.
 * @param dependency - Module whose exports are being searched.
 * @param name - Requested export name.
 * @param load - Resolver relative to the declaring file.
 * @returns A local value, remaining re-exports, or undefined for an unknown origin.
 */
function resolveName(
  dependency: Dependency,
  name: string,
  load: InstanceLookup,
) {
  const { source, names } = dependency
  const value = names.get(name)

  if (!names.has(name)) {
    return starSources(dependency, name, load)
  }

  if (!value) {
    return undefined
  }

  const forwarded = forwardedBinding(source, value)

  if (forwarded?.specifier != null && forwarded.name != null) {
    const target = load(source, forwarded.specifier)

    if (!target) {
      return undefined
    }

    if (!target.root) {
      return [{ dependency: target, name: forwarded.name }]
    }
  }

  return {
    source,
    value,
  }
}

/**
 * Search the re-export graph for a unique named binding. A repeated file and
 * name pair contributes only once, even across cycles and diamond imports.
 * @param dependency - First module selected by the importer.
 * @param name - Requested namespace property.
 * @param load - Resolve each edge relative to its own module.
 * @returns The defining expression and scope if all paths agree.
 */
export function namedValue(
  dependency: Dependency,
  name: string,
  load: InstanceLookup,
) {
  const pending = [{ dependency, name }]
  const seen = new Set<string>()
  let result: { source: t.SourceFile; value: t.Node } | undefined

  for (const item of pending) {
    const identity = JSON.stringify([item.dependency.file, item.name])

    if (seen.has(identity)) {
      continue
    }

    seen.add(identity)

    const next = resolveName(item.dependency, item.name, load)

    if (!next) {
      return undefined
    }

    if (Array.isArray(next)) {
      for (const edge of next) {
        pending.push(edge)
      }
    } else if (result) {
      return undefined
    } else {
      result = next
    }
  }

  return result
}
