import type { Visitors } from 'yuku'
import { GLOBAL_NAMES, PROTOTYPE_KEYS } from './features'

/**
 * Keep this filter in sync with the syntax and call visitors. Escapes can
 * spell identifiers or computed keys. Hexadecimal BigInts can end in a letter.
 * A method name followed by an assignment cannot be the callee of a call.
 */
const SCRIPT_CANDIDATE = new RegExp(
  [
    /[\\/#]|\?[?.]|&&=|\|\|=|\dn|0[xX]/.source,
    String.raw`\b(?:${[...GLOBAL_NAMES, 'import', 'export', 'static', 'new', 'await', 'catch'].join('|')})\b`,
    String.raw`\b(?:${[...PROTOTYPE_KEYS].join('|')})\b(?!\s*=)`,
  ].join('|'),
)

/**
 * Test parsed source for possible diagnostics and module links. Ambiguous
 * matches, including names inside strings, fall back to the full traversal.
 * @param code - Original source of the parsed script.
 * @param host - Platform global, which can be any configured identifier.
 * @returns Whether the shared JavaScript visitors need to run.
 */
export function needsScriptWalk(code: string, host?: string) {
  return (
    (host !== undefined && code.includes(host)) || SCRIPT_CANDIDATE.test(code)
  )
}

/**
 * Skip top-level assignments without changing sibling order for guard checks.
 * Restrict the test to disjoint ranges so nested functions are scanned at most once.
 * @param code - Original source of the parsed script.
 * @param host - Platform global for host calls.
 * @returns Visitor that skips assignments with no possible matches or links.
 */
export function assignmentFilter(code: string, host?: string): Visitors {
  return {
    ExpressionStatement(node, ctx) {
      if (
        ctx.parent?.type === 'Program' &&
        node.expression.type === 'AssignmentExpression' &&
        !needsScriptWalk(code.slice(node.start, node.end), host)
      ) {
        ctx.skip()
      }
    },
  }
}
