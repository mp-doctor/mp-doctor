import { tryParseFile } from '@mp-doctor/rule-sdk/runtime'
import type { RuleFile, MatchEmitter } from '@mp-doctor/types'
import { walk, type Node, type Property, type SourceFile } from 'yuku'

/**
 * JavaScript constructs outside the WXS subset with a distinct syntax tree node.
 */
const features = new Map<Node['type'], string>([
  ['ArrowFunctionExpression', 'Arrow function'],
  ['TemplateLiteral', 'Template literal'],
  ['ArrayPattern', 'Array destructuring'],
  ['ObjectPattern', 'Object destructuring'],
  ['AssignmentPattern', 'Default parameter or binding'],
  ['SpreadElement', 'Spread syntax'],
  ['RestElement', 'Rest syntax'],
  ['NewExpression', 'new expression'],
  ['ClassDeclaration', 'Class declaration'],
  ['ClassExpression', 'Class expression'],
  ['ImportDeclaration', 'ES module import'],
  ['ImportExpression', 'Dynamic import'],
  ['ExportNamedDeclaration', 'ES module export'],
  ['ExportDefaultDeclaration', 'ES module export'],
  ['ExportAllDeclaration', 'ES module export'],
  ['ForOfStatement', 'for...of'],
  ['ChainExpression', 'Optional chaining'],
  ['AwaitExpression', 'await'],
  ['YieldExpression', 'yield'],
])

/**
 * Identify object literal forms that require an explicit static key and value in WXS.
 * @param node - Property outside a destructuring pattern.
 * @returns Unsupported property form, if any.
 */
function propertyFeature(node: Property) {
  if (node.method || node.computed) {
    return node.method ? 'Method definition' : 'Computed property'
  }

  return node.shorthand ? 'Shorthand property' : undefined
}

/**
 * Distinguish unsupported forms from ordinary declarations and object properties.
 * @param node - Parsed WXS expression, binding or statement.
 * @returns Feature name for an unsupported construct.
 */
function featureName(node: Node) {
  if (node.type === 'VariableDeclaration' && node.kind !== 'var') {
    return `${node.kind} declaration`
  }

  if (node.type === 'Literal' && 'regex' in node) {
    return 'Regular expression literal'
  }

  if (node.type === 'Property') {
    return propertyFeature(node)
  }

  if (node.type === 'LogicalExpression' && node.operator === '??') {
    return 'Nullish coalescing'
  }

  return features.get(node.type)
}

/**
 * Visit the parsed module without interpreting strings and comments as code.
 * @param ast - Standalone or embedded module.
 * @param emit - Current artifact's event dispatcher.
 * @param start - UTF-16 offset of the module body in the original artifact.
 */
function checkSyntax(ast: SourceFile, emit: MatchEmitter, start: number) {
  walk(ast.program, {
    enter(node, context) {
      // Binding shorthand is part of the enclosing destructuring pattern.
      if (
        node.type === 'Property' &&
        context.parent?.type === 'ObjectPattern'
      ) {
        return
      }

      const feature = featureName(node)

      if (feature !== undefined) {
        emit('wechat/wxs-syntax', start + node.start, { feature })
      }
    },
    Function(node) {
      if (
        node.type !== 'ArrowFunctionExpression' &&
        (node.async || node.generator)
      ) {
        emit('wechat/wxs-syntax', start + node.start, {
          feature: node.async ? 'Async function' : 'Generator function',
        })
      }
    },
  })
}

/**
 * Reuse the scanner's shared syntax tree for external WXS modules.
 * @param file - Script selected by the scanner.
 * @param emit - Current file's event dispatcher.
 */
function inspect(file: RuleFile, emit: MatchEmitter) {
  const { filename, ast } = file

  if (/\.wxs$/i.test(filename) && ast && 'program' in ast) {
    checkSyntax(ast, emit, 0)
  }
}

/**
 * Keep script AST reuse enabled for ordinary JavaScript and identical WXS files.
 */
const analyzer = Object.assign(inspect, {
  kinds: ['script'] as const,
  reuseScriptAst: true,
})

/**
 * Share the stateless visitor across rule aliases and scans.
 * @returns A read-only analyzer for script artifacts.
 */
export function wxsAnalyzer() {
  return analyzer
}

/**
 * Translate parser errors and syntax diagnostics back to the containing WXML file.
 * @param code - Original text between the WXS tags.
 * @param start - First character after the opening tag.
 * @param emit - Template event dispatcher.
 */
export function inlineWxs(code: string, start: number, emit: MatchEmitter) {
  const file = tryParseFile(
    {
      filename: 'inline.wxs',
      kind: 'script',
      code,
      size: Buffer.byteLength(code),
      package: '',
    },
    (id, offset, details) => emit(id, start + offset, details),
  )

  if (file?.kind === 'script') {
    checkSyntax(file.ast, emit, start)
  }
}
