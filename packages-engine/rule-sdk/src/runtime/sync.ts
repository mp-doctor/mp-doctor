/**
 * A synchronous scan must finish all callbacks before aggregating results.
 * @param result - Return value of the extension callback.
 * @param label - Extension name and phase used in error messages.
 * @returns Original synchronous result. Throws for a Promise or thenable.
 * @example
 * ```typescript
 * import { syncResult } from '@mp-doctor/rule-sdk/runtime'
 * syncResult(true, 'local/debug shouldReport') // true
 * ```
 */
export function syncResult<T>(result: T, label: string): T {
  if (
    result !== null &&
    (typeof result === 'object' || typeof result === 'function') &&
    'then' in result &&
    typeof result.then === 'function'
  ) {
    // The callback has already run. Handle later rejections to avoid an unhandled rejection after the synchronous error.
    Promise.resolve(result).catch(() => undefined)

    throw new Error(`${label} must run synchronously`)
  }

  return result
}
