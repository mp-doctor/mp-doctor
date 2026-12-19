import type { PlatformHooks } from '@mp-doctor/types'
import data from './data/deprecated.json'

/**
 * Host and instance methods explicitly deprecated in the official declarations.
 */
const deprecated = new Map(Object.entries(data))

/**
 * Report migrations independently of the minimum version needed to call the API.
 * A feature guard cannot remove a deprecation.
 * @param method - Static method name on the unshadowed wx global.
 * @param offset - Method or alias position.
 * @param emit - Dispatch the migration and original documentation link.
 */
const checkDeprecation: NonNullable<PlatformHooks['instanceCall']> = (
  method,
  offset,
  emit,
) => {
  const entry = deprecated.get(method)

  if (entry) {
    const alternatives = entry.replacements.length
      ? `. Alternatives: ${entry.replacements.join(', ')}`
      : ''

    emit('wechat/deprecated-api', offset, {
      feature: `wx.${method} (deprecated since ${entry.since})${alternatives}`,
      url: entry.url,
    })
  }
}

/**
 * Subscribe to script calls only when navigation or migration checks need them.
 * @param enabled - Whether to inspect deprecated APIs, even without app.json.
 * @param navigate - Optional static navigation check.
 * @returns Host hooks for the shared script traversal.
 */
export function hostChecks(
  enabled: boolean,
  navigate: PlatformHooks['hostCall'],
): Pick<PlatformHooks, 'hostCall' | 'instanceCall'> {
  if (!enabled) {
    return navigate ? { hostCall: navigate } : {}
  }

  return {
    instanceCall: checkDeprecation,
    hostCall(file, method, call, emit) {
      const target =
        call.callee.type === 'SequenceExpression'
          ? call.callee.expressions.at(-1)
          : call.callee
      const offset =
        target?.type === 'MemberExpression'
          ? target.property.start
          : (target?.start ?? call.callee.start)

      checkDeprecation(method, offset, emit)

      navigate?.(file, method, call, emit)
    },
  }
}
