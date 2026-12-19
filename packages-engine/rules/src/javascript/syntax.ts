import type { HostApi, MatchEmitter } from '@mp-doctor/types'
import type * as t from 'yuku'
import { is } from 'yuku/utils'
import { globalRead, type Bindings } from './bindings'
import { LOGICAL_ASSIGNMENTS, RULE_ID_BY_API } from './features'
import { isGuarded } from './guards'
import { inspectRegExp } from './regexp'

/**
 * Exclude non-reference identifiers and local names before checking global APIs.
 * @param node - Identifier with a potential built-in name.
 * @param ctx - Current identifier position.
 * @param bindings - Shared name resolution for this file.
 * @param context - Current collector and host version requirements.
 */
function globalReference(
  node: t.Identifier,
  ctx: t.WalkContext,
  bindings: Bindings,
  {
    emit,
    versions,
  }: { emit: MatchEmitter; versions: HostApi['globalVersions'] },
) {
  const ruleId = RULE_ID_BY_API.get(node.name)
  const parent = ctx.parent

  if (ruleId === undefined || !globalRead(node, ctx, bindings)) {
    return
  }

  const probe =
    parent?.type === 'UnaryExpression' && parent.operator === 'typeof'

  const minimum = versions?.[node.name]

  emit(ruleId, node.start, {
    ...(minimum !== undefined && { minimum }),
    guarded: probe || isGuarded(node, ctx, bindings.model, node.name),
  })
}

/**
 * Assemble syntax and global reference checks for the shared Yuku walk.
 * @param bindings - Shared lookups for the script.
 * @param emit - Collector that tracks the execution phase.
 * @param checkRegexp - Whether to inspect regular expression literals.
 * @param versions - Platform-specific global availability.
 * @returns Visitors that do not perform module resolution.
 */
export function syntax(
  bindings: Bindings,
  emit: MatchEmitter,
  checkRegexp = true,
  versions?: HostApi['globalVersions'],
) {
  const context = { emit, versions }

  return {
    ...languageSyntax(emit),
    ChainExpression(node) {
      // All optional accesses and calls in one chain share its starting offset.
      emit('js/optional-chaining', node.start)
    },
    Identifier(node, ctx) {
      globalReference(node, ctx, bindings, context)
    },
    LogicalExpression(node, ctx) {
      if (node.operator === '??') {
        emit('js/nullish-coalescing', node.start)
      }

      // uni-app uses Math || require(...) to mark unreachable page dependencies.
      if (
        node.operator === '||' &&
        node.left.type === 'Identifier' &&
        node.left.name === 'Math' &&
        !bindings.local(node.left, ctx)
      ) {
        ctx.skip()
      }
    },
    AssignmentExpression(node) {
      if (LOGICAL_ASSIGNMENTS.has(node.operator)) {
        emit('js/logical-assignment', node.start)
      }
    },
    PropertyDefinition(node) {
      if (node.key.type === 'PrivateIdentifier') {
        emit('js/private-fields', node.start)
      }
    },
    StaticBlock(node) {
      emit('js/static-block', node.start)
    },
    Literal(node) {
      if ('bigint' in node) {
        emit('js/no-bigint', node.start)
      }

      if ('regex' in node && checkRegexp) {
        inspectRegExp(node.regex.pattern, node.regex.flags, node.start, emit)
      }
    },
  } satisfies t.Visitors
}

/**
 * Check module-only await expressions, private methods and optional catch parameters.
 * @param emit - Record a syntax match at the start of its node.
 * @returns Visitors for language constructs independent of identifier bindings.
 */
function languageSyntax(emit: MatchEmitter) {
  function topLevelAwait(
    node: t.AwaitExpression | t.ForOfStatement,
    ctx: t.WalkContext,
  ) {
    if (!ctx.ancestors().some(parent => is.Function(parent))) {
      emit('js/top-level-await', node.start)
    }
  }

  return {
    AwaitExpression: topLevelAwait,
    ForOfStatement(node, ctx) {
      if (node.await) {
        topLevelAwait(node, ctx)
      }
    },
    CatchClause(node) {
      if (!node.param) {
        emit('js/optional-catch-binding', node.start)
      }
    },
    MethodDefinition(node) {
      if (node.key.type === 'PrivateIdentifier') {
        emit('js/private-methods', node.start)
      }
    },
  } satisfies t.Visitors
}
