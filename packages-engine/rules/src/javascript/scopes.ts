import {
  walk,
  type Identifier,
  type Node,
  type Program,
  type SourceFile,
  type VariableDeclarator,
  type Visitors,
  type WalkContext,
} from 'yuku'
import { is } from 'yuku/utils'
import { literal } from './guards'

/**
 * Recognize a literal CommonJS import assigned to a single local name.
 * @param declaration - Variable initializer to inspect.
 * @returns The local name, loader and module specifier for a direct require call.
 */
export function requiredModule({ id, init }: VariableDeclarator) {
  if (
    id.type !== 'Identifier' ||
    init?.type !== 'CallExpression' ||
    init.optional ||
    init.callee.type !== 'Identifier' ||
    init.callee.name !== 'require'
  ) {
    return undefined
  }

  const specifier = literal(init.arguments[0])

  return specifier == null ? undefined : { id, callee: init.callee, specifier }
}

/**
 * Skip scope indexing for a single top-level CommonJS import used exactly
 * once as a method receiver. Extra spellings in strings or comments simply
 * send the file through the regular declaration walk.
 * @param source - Script without escaped identifiers.
 * @param receiver - Identifier used as the object of a member call.
 * @returns Static specifier, or undefined when the binding needs inspection.
 */
export function singleImport(source: SourceFile, receiver: Identifier) {
  const code = source.source
  const { name, start, end } = receiver
  const loader = code.indexOf('require')

  if (loader < 0 || code.indexOf('require', loader + 1) >= 0) {
    return undefined
  }

  const statement = source.program.body.find(item => item.end > loader)

  if (!is.VariableDeclaration(statement) || statement.kind !== 'const') {
    return undefined
  }

  const declaration = statement.declarations.find(
    item =>
      item.id.type === 'Identifier' &&
      item.id.name !== 'arguments' &&
      item.id.name === name,
  )
  const module = declaration && requiredModule(declaration)

  if (!module || code.indexOf(name) !== module.id.start) {
    return undefined
  }

  return code.indexOf(name, module.id.end) === start &&
    code.indexOf(name, end) < 0
    ? module.specifier
    : undefined
}

/**
 * Visit names in binding patterns and assignment targets without treating
 * property keys, default values or writes to object members as declarations.
 * @param node - Pattern, possibly a hole in an array.
 * @param owner - Scope for a declaration or the expression performing a write.
 * @param visit - Record one decoded identifier and its owner.
 */
export function pattern(
  node: Node | null,
  owner: Node,
  visit: (name: string, scope: Node, id: Identifier) => void,
) {
  if (!node) {
    return
  }

  if (node.type === 'Identifier') {
    visit(node.name, owner, node)
  } else if (node.type === 'ObjectPattern') {
    for (const item of node.properties) {
      pattern(
        item.type === 'RestElement' ? item.argument : item.value,
        owner,
        visit,
      )
    }
  } else if (node.type === 'ArrayPattern') {
    for (const item of node.elements) {
      pattern(item, owner, visit)
    }
  } else if (node.type === 'RestElement') {
    pattern(node.argument, owner, visit)
  } else if (node.type === 'AssignmentPattern') {
    pattern(node.left, owner, visit)
  }
}

/**
 * Collect top-level module candidates before walking nested declarations.
 * @param program - Complete script, including declarations after their uses.
 * @returns Constants that may be resolved without a semantic model.
 */
function moduleCandidates(program: Program) {
  const modules = new Map<string, string>()

  for (const statement of program.body) {
    if (
      statement.type !== 'VariableDeclaration' ||
      statement.kind !== 'const'
    ) {
      continue
    }

    for (const declaration of statement.declarations) {
      const module = requiredModule(declaration)

      // Ordinary functions introduce an implicit arguments binding.
      if (module && module.id.name !== 'arguments') {
        modules.set(module.id.name, module.specifier)
      }
    }
  }

  return modules
}

/**
 * Track the nearest lexical block and the destination of hoisted var names.
 * Function parameters belong to the function, while its body declarations
 * must stay invisible to default parameter initializers.
 * @param program - Outer scope of the file.
 * @returns Scope stack and hooks for the declaration walk.
 */
function scopeStack(program: Program) {
  const blocks: Node[] = [program]
  const bodies: Node[] = [program]
  const block = {
    enter(node: Node) {
      blocks.push(node)
    },
    leave() {
      blocks.pop()
    },
  }

  const body = {
    enter(node: Node, ctx: WalkContext) {
      block.enter(node)

      if (node.type === 'StaticBlock' || is.Function(ctx.parent)) {
        bodies.push(node)
      }
    },
    leave(node: Node) {
      if (bodies.at(-1) === node) {
        bodies.pop()
      }

      block.leave()
    },
  }

  return {
    local: () => blocks.at(-1) ?? program,
    hoist: () => bodies.at(-1) ?? program,
    visitors: {
      BlockStatement: body,
      StaticBlock: body,
      ForStatement: block,
      ForInStatement: block,
      ForOfStatement: block,
      SwitchStatement: block,
    },
  }
}

/**
 * Defer module resolution for a receiver that might have been reassigned.
 * Check the whole file because a later write also affects earlier lookups.
 * @param modules - CommonJS constants with static specifiers.
 * @param dynamic - Names that need semantic write or declaration checks.
 * @returns Assignment visitors, omitted for files without module candidates.
 */
function moduleWrites(
  modules: ReadonlyMap<string, string>,
  dynamic: Set<string>,
): Visitors {
  function write(name: string) {
    if (modules.has(name)) {
      dynamic.add(name)
    }
  }

  if (!modules.size) {
    return {}
  }

  return {
    AssignmentExpression(node) {
      pattern(node.left, node, write)
    },
    UpdateExpression(node) {
      pattern(node.argument, node, write)
    },
    ForInStatement(node) {
      pattern(node.left, node, write)
    },
    ForOfStatement(node) {
      pattern(node.left, node, write)
    },
  }
}

/**
 * Index only names that can change global or module checks. Each name points
 * to its declaring scope nodes so lookups follow the current walk's ancestors.
 * @param program - Parsed script.
 * @param globals - Built-in names used by the JavaScript checks.
 * @param host - Platform global, if the adapter defines one.
 * @returns Lexical owners, static module specifiers and names requiring Yuku.
 */
function scopeIndex(
  program: Program,
  globals: ReadonlySet<string>,
  host: string | undefined,
) {
  const modules = moduleCandidates(program)
  const owners = new Map<string, Set<Node>>()
  const uncertain = new Set<string>()
  const dynamic = new Set<string>()

  function declare(name: string, owner: Node) {
    if (name !== host && !globals.has(name) && !modules.has(name)) {
      return
    }

    // A switch discriminant is evaluated outside the shared case scope.
    if (owner.type === 'SwitchStatement') {
      uncertain.add(name)

      return
    }

    let scopes = owners.get(name)

    if (!scopes) {
      scopes = new Set()
      owners.set(name, scopes)
    }

    scopes.add(owner)
  }

  return {
    program,
    declare,
    owners,
    modules,
    uncertain,
    dynamic,
  }
}

/**
 * Record lexical declarations before resolving any references, including
 * those that appear before the corresponding declaration.
 * @param stack - Active lexical and function bodies.
 * @param index - Bindings and module candidates for the current script.
 * @returns Visitors sharing the active scope stack.
 */
function declarationVisitors(
  stack: ReturnType<typeof scopeStack>,
  index: ReturnType<typeof scopeIndex>,
): Visitors {
  const { program, declare, modules, dynamic, uncertain } = index

  return {
    Function(node, ctx) {
      if (node.type === 'FunctionDeclaration' && node.id) {
        // Block functions can introduce an extra outer binding in sloppy code.
        if (
          stack.local() !== stack.hoist() ||
          is.IfStatement(ctx.parent) ||
          is.LabeledStatement(ctx.parent)
        ) {
          uncertain.add(node.id.name)
        } else {
          declare(node.id.name, stack.local())
        }
      } else if (node.id) {
        declare(node.id.name, node)
      }

      for (const param of node.params) {
        pattern(param, node, declare)
      }
    },
    Class(node) {
      if (node.id) {
        declare(
          node.id.name,
          node.type === 'ClassExpression' ? node : stack.local(),
        )
      }
    },
    CatchClause(node) {
      pattern(node.param, node, declare)
    },
    ImportDeclaration(node) {
      for (const item of node.specifiers) {
        declare(item.local.name, program)

        if (item.type === 'ImportNamespaceSpecifier') {
          dynamic.add(item.local.name)
        }
      }
    },
    VariableDeclaration(node) {
      const owner = node.kind === 'var' ? stack.hoist() : stack.local()

      for (const declaration of node.declarations) {
        pattern(declaration.id, owner, declare)
        const module = requiredModule(declaration)

        if (module && (owner !== program || !modules.has(module.id.name))) {
          dynamic.add(module.id.name)
        }
      }
    },
  }
}

/**
 * Resolve forward declarations and later writes in one walk, recording only
 * scopes that can affect a global API or a CommonJS receiver.
 * @param program - Complete script.
 * @param globals - Global identifiers recognized by the current analyzer.
 * @param host - Optional platform API name.
 * @returns Lookups for a later visit, using the same syntax nodes.
 */
export function lexicalScopes(
  program: Program,
  globals: ReadonlySet<string>,
  host: string | undefined,
) {
  const stack = scopeStack(program)
  const index = scopeIndex(program, globals, host)
  const { owners, modules, uncertain, dynamic } = index

  walk(program, [
    stack.visitors,
    declarationVisitors(stack, index),
    moduleWrites(modules, dynamic),
  ])

  return {
    /**
     * Check all enclosing scopes, including declarations after the use.
     * @param name - Decoded global identifier.
     * @param ctx - Active walk position.
     * @returns Whether a local binding exists, or undefined for a semantic lookup.
     */
    local(name: string, ctx: WalkContext) {
      if (uncertain.has(name)) {
        return undefined
      }

      const declared = owners.get(name)

      return !!declared && ctx.ancestors().some(parent => declared.has(parent))
    },
    /**
     * Distinguish a top-level import from a shadowing declaration.
     * @param name - Identifier used as a method receiver.
     * @param ctx - Active walk position of the call.
     * @returns A module path, false for a non-module, or undefined for a semantic lookup.
     */
    direct(name: string, ctx: WalkContext) {
      if (
        dynamic.has(name) ||
        uncertain.has(name) ||
        uncertain.has('require')
      ) {
        return undefined
      }

      const target = modules.get(name)

      if (
        target === undefined ||
        owners.get('require')?.has(program) === true
      ) {
        return false
      }

      const declared = owners.get(name)

      return declared &&
        ctx
          .ancestors()
          .some(parent => parent !== program && declared.has(parent))
        ? false
        : target
    },
  }
}
