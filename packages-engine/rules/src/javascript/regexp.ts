import { RegExpParser, visitRegExpAST } from '@eslint-community/regexpp'
import type { MatchEmitter, RuleId } from '@mp-doctor/types'
import type * as t from 'yuku'
import { literal } from './guards'

/**
 * Reuse the parser to distinguish escapes from ordinary characters according to regex syntax.
 */
const parser = new RegExpParser()

/**
 * Inspect static regular expressions and count each feature only once per expression.
 * @param pattern - Decoded pattern.
 * @param flags - Flags from the literal or constructor.
 * @param offset - Start offset in the generated file.
 * @param emit - Record a finding.
 */
export function inspectRegExp(
  pattern: string,
  flags: string,
  offset: number,
  emit: MatchEmitter,
) {
  const found = new Set<RuleId>()

  if (flags.includes('s')) {
    found.add('regexp/dot-all')
  }

  if (flags.includes('d')) {
    found.add('regexp/indices')
  }

  if (flags.includes('v')) {
    found.add('regexp/unicode-sets')
  }

  try {
    const ast = parser.parsePattern(pattern, 0, pattern.length, {
      unicode: flags.includes('u'),
      unicodeSets: flags.includes('v'),
    })

    visitRegExpAST(ast, {
      onModifiersEnter() {
        found.add('regexp/inline-modifiers')
      },
      onCharacterSetEnter(node) {
        if (node.kind === 'property') {
          found.add('regexp/unicode-property-escapes')
        }
      },
      onAssertionEnter(node) {
        if (node.kind === 'lookbehind') {
          found.add('regexp/lookbehind')
        }
      },
      onCapturingGroupEnter(node) {
        if (node.name !== null) {
          found.add('regexp/named-group')
        }
      },
    })
  } catch (cause) {
    emit('parse/error', offset, { feature: String(cause) })
  }

  for (const id of found) {
    emit(id, offset)
  }
}

/**
 * Parse literal constructor arguments only when the flags are also static.
 * @param pattern - Decoded regular expression.
 * @param args - Constructor arguments.
 * @param offset - UTF-16 offset of the call.
 * @param emit - Report regular expression features and errors.
 */
export function constructorPattern(
  pattern: string,
  args: t.Argument[],
  offset: number,
  emit: MatchEmitter,
) {
  const flags = args.length > 1 ? literal(args[1]) : ''

  if (flags != null) {
    inspectRegExp(pattern, flags, offset, emit)
  }
}
