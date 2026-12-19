import type { MatchEmitter, PlatformContext, RuleFile } from '@mp-doctor/types'
import { walk } from 'yuku'
import { failureOffset, tryParseFile } from './parser'
import { scriptAst } from './script-ast'

/**
 * Limit pending syntax trees by source length in UTF-16 code units. A small minified
 * script can expand to many times its source size in syntax nodes.
 */
const MAX_PENDING_CODE_UNITS = 256 * 1024

/**
 * Keep only small trees alive across files. When many early parser allocations
 * survive collection, V8 can allocate later short-lived nodes in old space.
 */
const MAX_PENDING_AST_NODES = 2048

/**
 * Bound metadata for large numbers of tiny or empty dependencies.
 */
const MAX_PENDING_SCRIPTS = 128

/**
 * Maximum length of a repeated script in UTF-16 code units. Keep at most one
 * small tree across visits, independently of the forward dependency cache.
 */
const MAX_REPEATED_CODE_UNITS = 16 * 1024

/**
 * Count syntax nodes only up to the remaining cache capacity. A long comment
 * and a dense expression can have similar source lengths but very different trees.
 * @param ast - Successfully parsed dependency, absent on syntax errors.
 * @param remaining - Number of nodes that still fit in the cache.
 * @returns Node count, or one more than the available capacity for larger trees.
 */
function nodeCount(
  ast: ReturnType<typeof scriptAst> | undefined,
  remaining: number,
) {
  let count = 0

  if (ast) {
    walk(ast.program, {
      enter(_, context) {
        if (++count > remaining) {
          context.stop()
        }
      },
    })
  }

  return count
}

/**
 * Capture parser errors so only the main file visit reports a syntax failure.
 * @param code - Normalized script text.
 * @returns Parsed tree or the original parser error.
 */
function preload(code: string) {
  try {
    return {
      code,
      ast: scriptAst(code),
    }
  } catch (cause) {
    return {
      code,
      cause,
    }
  }
}

/**
 * Bound pending trees independently by node count, source length and file count.
 * @returns A per-scan cache that releases all three budgets on consumption.
 */
function pendingScripts() {
  const pending = new Map<
    string,
    ReturnType<typeof preload> & { nodes: number }
  >()
  let pendingLength = 0
  let pendingNodes = 0

  function remember(filename: string, result: ReturnType<typeof preload>) {
    if (
      pending.size >= MAX_PENDING_SCRIPTS ||
      pendingLength + result.code.length > MAX_PENDING_CODE_UNITS
    ) {
      return
    }

    const nodes = nodeCount(result.ast, MAX_PENDING_AST_NODES - pendingNodes)

    if (pendingNodes + nodes <= MAX_PENDING_AST_NODES) {
      pending.set(filename, { ...result, nodes })
      pendingLength += result.code.length
      pendingNodes += nodes
    }
  }

  function take(filename: string) {
    const cached = pending.get(filename)

    if (cached) {
      pending.delete(filename)
      pendingLength -= cached.code.length
      pendingNodes -= cached.nodes
    }

    return cached
  }

  return {
    get: (filename: string) => pending.get(filename),
    remember,
    take,
  }
}

/**
 * Dependency lookups can precede file scans. Reuse trees within the budget and
 * leave syntax error reporting to the main scan.
 * @param read - Read the text of an indexed dependency.
 * @returns Parser shared by dependency lookups and file scans.
 */
export function scriptCache(read: PlatformContext['read']) {
  const pending = pendingScripts()
  const failed = new Set<string>()
  let previous: string | undefined
  let repeated: ReturnType<typeof scriptAst> | undefined

  function parseScript(filename: string) {
    if (failed.has(filename)) {
      return undefined
    }

    const cached = pending.get(filename)

    if (cached) {
      return cached.ast
    }

    const result = preload(read(filename))

    pending.remember(filename, result)

    return result.ast
  }

  function loadScript({ filename, code }: RuleFile, reuseScriptAst: boolean) {
    const cached = pending.take(filename)
    const reusable =
      reuseScriptAst && !cached && code.length <= MAX_REPEATED_CODE_UNITS
    const duplicate = reusable && previous === code

    if (duplicate && repeated) {
      return {
        code,
        ast: repeated,
      }
    }

    // Wait for a second occurrence before retaining a tree. Distinct scripts
    // can then be collected during the next parse. Preloads may be visible to hooks.
    previous = reusable ? code : undefined
    repeated = undefined
    const result = cached?.code === code ? cached : preload(code)

    if (duplicate) {
      repeated = result.ast
    }

    return result
  }

  function parse(file: RuleFile, emit: MatchEmitter, reuseScriptAst = false) {
    if (file.kind !== 'script') {
      return tryParseFile(file, emit)
    }

    const result = loadScript(file, reuseScriptAst)

    if (!result.ast) {
      failed.add(file.filename)
      emit('parse/error', failureOffset(result.cause), {
        feature: String(result.cause),
      })

      return undefined
    }

    return {
      ...file,
      ast: result.ast,
    }
  }

  return {
    parseScript,
    parse,
  }
}
