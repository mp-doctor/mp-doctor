import { parse, type Diagnostic, type SourceFile } from 'yuku'
import { is } from 'yuku/utils'

/**
 * Point strict directive errors at the function's parameter list or declaration.
 * @param file - Script containing the directive.
 * @param offset - Start of the strict directive.
 * @returns Enclosing function offset, or the supplied offset after parser recovery.
 */
function functionStart(file: SourceFile, offset: number) {
  const node = file.nodeAt(offset)

  if (node) {
    for (const parent of file.ancestors(node)) {
      if (is.Function(parent)) {
        return parent.start
      }
    }
  }

  return offset
}

/**
 * The incomplete string is absent from Yuku's token list. Collect tokens only
 * for this error to locate the opening quote after the last token or comment.
 * @param file - Script ending in an incomplete string.
 * @param offset - Position at which the lexer stopped.
 * @returns Opening quote offset or the original error position.
 */
function stringStart(file: SourceFile, offset: number) {
  const { tokens, comments } = parse(file.source, {
    sourceType: file.sourceType,
    tokens: true,
  })
  const from = Math.max(
    tokens.length ? tokens.end(tokens.length - 1) : 0,
    comments.at(-1)?.end ?? 0,
  )
  const quote = file.source.slice(from, offset).search(/['"]/)

  return quote < 0 ? offset : from + quote
}

/**
 * Keep common syntax error locations and labels stable because the baseline
 * fingerprint includes both the feature text and the source fragment.
 * @param file - Script with at least one parser error.
 * @param error - First error in source order.
 * @returns Syntax error with a UTF-16 offset for the file collector.
 */
function syntaxError(file: SourceFile, error: Diagnostic) {
  let { start, message } = error

  if (message === 'Unterminated parenthesized expression') {
    // A missing expression is reported at the opening parenthesis by Yuku.
    start = file.source.length
    message = 'Unexpected token'
  } else if (message === 'Unterminated string literal') {
    start = stringStart(file, start)
    message = 'Unterminated string constant.'
  } else if (message.includes('non-simple parameter list')) {
    start = functionStart(file, start)
    message =
      "Illegal 'use strict' directive in function with non-simple parameter list."
  } else if (message.startsWith('Cannot redeclare block-scoped variable ')) {
    message = `Identifier ${message.slice('Cannot redeclare block-scoped variable '.length)} has already been declared.`
  } else if (
    message.startsWith('Expected ') &&
    message.includes(', but found ')
  ) {
    message = 'Unexpected token'
  }

  const { line, column } = file.locate(start)

  return Object.assign(new SyntaxError(`${message} (${line}:${column})`), {
    pos: start,
  })
}

/**
 * Parse compiled JavaScript with early errors enabled and defer binding resolution
 * until an analyzer needs it. CommonJS permits top-level returns in bundled code.
 * @param code - Script text with the BOM removed.
 * @returns Shared Yuku source file. Throws on the first syntax error.
 * @example
 * ```typescript
 * import { scriptAst } from '@mp-doctor/rule-sdk/runtime'
 * scriptAst('return 1').program.body[0]?.type // 'ReturnStatement'
 * ```
 */
export function scriptAst(code: string) {
  const options = {
    analyze: false,
    semanticErrors: true,
    preserveParens: false,
  }
  const script = parse(code, { ...options, sourceType: 'commonjs' })
  const error = script.diagnostics.find(item => item.severity === 'error')

  if (!error) {
    return script
  }

  // ESM declarations and top-level await may only succeed in module mode.
  const module = parse(code, {
    ...options,
    sourceType: 'module',
  })
  const moduleError = module.diagnostics.find(item => item.severity === 'error')

  if (!moduleError) {
    return module
  }

  if (error.message.includes('outside a module')) {
    throw syntaxError(module, moduleError)
  }

  throw syntaxError(script, error)
}
