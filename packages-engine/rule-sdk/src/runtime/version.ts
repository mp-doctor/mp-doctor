/**
 * Compare numeric version components to distinguish 15.10 from 15.1.
 * @param actual - Version configured for the project.
 * @param minimum - Minimum version in the data.
 * @returns Whether the target meets the minimum version.
 * @example
 * ```typescript
 * import { atLeast } from '@mp-doctor/rule-sdk/runtime'
 * atLeast('15.10', '15.2') // true
 * ```
 */
export function atLeast(actual: string, minimum: string) {
  const parts = actual.split('.').map(Number)
  const required = minimum.split('.').map(Number)

  for (let i = 0; i < Math.max(parts.length, required.length); i++) {
    const delta = (parts[i] ?? 0) - (required[i] ?? 0)

    if (delta !== 0) {
      return delta > 0
    }
  }

  return true
}
