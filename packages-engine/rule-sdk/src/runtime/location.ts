import type { PlatformAdapter } from '@mp-doctor/types'
import { fileKind } from './files'

/**
 * Use binary search over newline offsets to avoid splitting large files for every match.
 * @param code - Build artifact text.
 * @returns A function that converts a character offset to a line and column.
 * @example
 * ```typescript
 * import { locator } from '@mp-doctor/rule-sdk/runtime'
 * locator('abc')(1) // { line: 1, column: 2 }
 * ```
 */
export function locator(code: string) {
  const starts = [0]

  for (const match of code.matchAll(/\r\n?|\n|\u2028|\u2029/g)) {
    starts.push(match.index + match[0].length)
  }

  return (offset: number) => {
    let low = 0
    let high = starts.length

    while (low + 1 < high) {
      const mid = Math.floor((low + high) / 2)

      if ((starts[mid] ?? 0) <= offset) {
        low = mid
      } else {
        high = mid
      }
    }

    return {
      line: low + 1,
      column: offset - (starts[low] ?? 0) + 1,
    }
  }
}

/**
 * Resolve explicit rule positions only within indexed artifacts. Retain one line
 * index for consecutive reports in the same file without holding the whole build.
 * @param files - Paths available to rule hooks.
 * @param read - Read text with any leading BOM removed.
 * @param extensions - Platform-specific text formats.
 * @returns A checked location and the text used for snippets.
 * @example
 * ```typescript
 * import { createArtifactLocator } from '@mp-doctor/rule-sdk/runtime'
 * const locate = createArtifactLocator(new Set(['a.js']), () => 'x')
 * locate('a.js', 1).location.column // 2
 * ```
 */
export function createArtifactLocator(
  files: ReadonlySet<string>,
  read: (file: string) => string,
  extensions?: PlatformAdapter['extensions'],
) {
  let last:
    | { file: string; code: string; locate: ReturnType<typeof locator> }
    | undefined

  return (file: string, offset: number) => {
    if (!files.has(file)) {
      throw new Error(`Unknown diagnostic file: ${file}`)
    }

    if (last?.file !== file) {
      const code = fileKind(file, extensions) === 'asset' ? '' : read(file)

      last = { file, code, locate: locator(code) }
    }

    if (
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      offset > last.code.length
    ) {
      throw new Error(`Out-of-bounds offset in ${file}: ${offset}`)
    }

    return {
      code: last.code,
      location: { file, ...last.locate(offset) },
    }
  }
}
