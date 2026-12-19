import { posix } from 'node:path'
import type { RuleFile } from '@mp-doctor/types'
import { walk } from 'yuku'
import type * as t from 'yuku'
import { property } from '../javascript/guards'
import { staticKey } from '../javascript/instance-bindings'

/**
 * Extract the known portion of a route before interpolation or concatenation.
 * @param node - URL or share path expression.
 * @returns Literal prefix and whether the path can continue at runtime.
 */
function literal(node: t.Node) {
  let current = node

  while (current.type === 'BinaryExpression' && current.operator === '+') {
    current = current.left
  }

  if (current.type === 'TemplateLiteral') {
    return {
      text: current.quasis[0]?.value.cooked,
      dynamic: current.expressions.length > 0 || current !== node,
    }
  }

  if (current.type === 'Literal' && typeof current.value === 'string') {
    return {
      text: current.value,
      dynamic: current !== node,
    }
  }

  return undefined
}

/**
 * Keep unrelated object fields and outbound mini program links out of the local route graph.
 * @param ast - Script containing the option.
 * @param node - Candidate path or URL.
 * @param key - Static option name.
 * @returns Whether the field belongs to an in-app navigation or sharing operation.
 */
function routeOption(ast: t.SourceFile, node: t.Property, key: string) {
  const object = ast.parentOf(node)

  if (object?.type !== 'ObjectExpression') {
    return false
  }

  const owner = ast.parentOf(object)

  if (key === 'url') {
    return (
      owner?.type === 'CallExpression' &&
      owner.callee.type === 'MemberExpression' &&
      ['navigateTo', 'redirectTo', 'reLaunch', 'switchTab'].includes(
        property(owner.callee) ?? '',
      )
    )
  }

  for (let current = owner; current; current = ast.parentOf(current)) {
    if (current.type === 'Property') {
      return staticKey(current) === 'onShareAppMessage'
    }
  }

  return false
}

/**
 * Collect hints separately from resolved links so approximate destinations never enter exported graphs.
 * @param file - Navigation template or script containing share options.
 * @returns Exact paths and bounded prefixes relative to the build root.
 */
export function routeHints(file: RuleFile) {
  const exact = new Set<string>()
  const prefixes = new Set<string>()

  function add(text: string, dynamic: boolean) {
    const [path] = text.split(/[?#]/)

    if (path === undefined || !path || /^(?:[\w-]+:|\/\/)/.test(path)) {
      return
    }

    const targets = dynamic && path === text ? prefixes : exact

    targets.add(
      posix
        .join(path.startsWith('/') ? '/' : posix.dirname(file.filename), path)
        .replace(/^\//, ''),
    )
  }

  const { ast } = file

  if (ast && 'program' in ast) {
    walk(ast.program, {
      Property(node) {
        const key = staticKey(node)

        if (key !== 'url' && key !== 'path') {
          return
        }

        const value = literal(node.value)

        if (
          value?.text != null &&
          (key === 'path' || value.dynamic) &&
          routeOption(ast, node, key)
        ) {
          add(value.text, value.dynamic)
        }
      },
    })
  } else if (file.kind === 'template') {
    for (const [tag] of file.code.matchAll(/<navigator\b[^>]*>/gi)) {
      if (/\btarget\s*=\s*["']miniProgram["']/i.test(tag)) {
        continue
      }

      const url = /\surl\s*=\s*(["'])(.*?)\1/is.exec(tag)?.[2]

      if (url?.includes('{{') === true) {
        add(url.slice(0, url.indexOf('{{')), true)
      }
    }
  }

  return {
    exact,
    prefixes,
  }
}
