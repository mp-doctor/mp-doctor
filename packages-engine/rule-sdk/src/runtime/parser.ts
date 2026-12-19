import type { MatchEmitter, RuleFile } from '@mp-doctor/types'
import { parse as parseStyle } from 'postcss'
import { scriptAst } from './script-ast'

/**
 * Parse each script and stylesheet once and share the result across rules.
 * @param file - Unparsed artifact.
 * @returns File with its corresponding syntax tree.
 * @example
 * ```typescript
 * import { parseFile } from '@mp-doctor/rule-sdk/runtime'
 * parseFile({ filename: 'a.js', kind: 'script', code: '', size: 0, package: '' })
 * ```
 */
export function parseFile(file: RuleFile) {
  if (file.kind === 'script') {
    return {
      ...file,
      kind: file.kind,
      ast: scriptAst(file.code),
    }
  }

  if (file.kind === 'style') {
    return {
      ...file,
      kind: file.kind,
      ast: parseStyle(file.code, { from: undefined }),
    }
  }

  return {
    ...file,
    kind: file.kind,
    ast: undefined,
  }
}

/**
 * Extract the character offset reported by the parser.
 * @param cause - Parse error.
 * @returns Reported offset, defaulting to the start of the file when no location is available.
 */
export function failureOffset(cause: unknown) {
  if (cause instanceof Error) {
    if ('pos' in cause && typeof cause.pos === 'number') {
      return cause.pos
    }

    if ('offset' in cause && typeof cause.offset === 'number') {
      return cause.offset
    }
  }

  return 0
}

/**
 * Parse one artifact and forward syntax errors to the scanner. Text hooks can still read the original content.
 * @param file - Artifact with the BOM removed.
 * @param emit - Dispatch parse errors to rules subscribed to parse/error.
 * @returns Parsed artifact, or undefined on failure.
 * @example
 * ```typescript
 * import { tryParseFile } from '@mp-doctor/rule-sdk/runtime'
 * tryParseFile({ filename: 'a.js', kind: 'script', code: '(', size: 1, package: '' }) // undefined
 * ```
 */
export function tryParseFile(file: RuleFile, emit?: MatchEmitter) {
  try {
    return parseFile(file)
  } catch (cause) {
    emit?.('parse/error', failureOffset(cause), { feature: String(cause) })

    return undefined
  }
}
