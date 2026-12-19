import {
  parseTree,
  type JSONPath,
  type Node,
  type ParseError,
} from 'jsonc-parser'
import * as v from 'valibot'

/**
 * Locate the first syntax error without relaxing JSON.parse's strict syntax.
 * @param code - Invalid configuration text.
 * @returns UTF-16 offset of the first invalid token.
 */
export function syntaxOffset(code: string) {
  const errors: ParseError[] = []

  parseTree(code, errors, { disallowComments: true })

  return errors[0]?.offset ?? 0
}

/**
 * Follow a single array index or decoded property name.
 * @param node - Container at the current JSON path.
 * @param part - Next segment of the path.
 * @returns The child value selected by JSON.parse.
 */
function childAt(node: Node | undefined, part: string | number) {
  const children = node?.children

  if (typeof part === 'number') {
    return children?.[part]
  }

  // JSON.parse keeps the last declaration of a repeated property.
  return children?.findLast(child => child.children?.[0]?.value === part)
    ?.children?.[1]
}

/**
 * Build a position tree only when a diagnostic or static link needs it.
 * @param code - Original, validated JSON text.
 * @returns A lookup for value tokens or their property keys.
 */
export function jsonLocator(code: string) {
  let root: Node | undefined

  return (path: JSONPath, key = false) => {
    root ??= parseTree(code)
    let node = root

    for (const part of path) {
      const child = childAt(node, part)

      // A missing required field has no token. Point to its containing object.
      if (!child) {
        break
      }

      node = child
    }

    return (key ? node?.parent : node)?.offset ?? 0
  }
}

/**
 * Translate a validation path into the location of the offending value.
 * @param issues - Schema failures in validation order.
 * @param locate - Position lookup for the original text.
 * @returns The original validation message and its source offset.
 */
export function validationError(
  issues: [v.BaseIssue<unknown>, ...v.BaseIssue<unknown>[]],
  locate: ReturnType<typeof jsonLocator>,
) {
  const path =
    issues[0].path?.map(({ key }) =>
      typeof key === 'number' ? key : String(key),
    ) ?? []

  return {
    feature: String(new v.ValiError(issues)),
    offset: locate(path),
  }
}
