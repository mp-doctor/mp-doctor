import { extname } from 'node:path'
import type { FileKind, PlatformAdapter } from '@mp-doctor/types'

/**
 * All artifact types available to file hooks.
 */
export const fileKinds: readonly FileKind[] = [
  'script',
  'style',
  'json',
  'template',
  'asset',
]

/**
 * Classify artifacts using the platform's additional file extensions.
 * @param filename - Relative path to the build artifact.
 * @param extensions - Extensions declared by the platform.
 * @returns Name of the file visitor hook.
 * @example
 * ```typescript
 * import { fileKind } from '@mp-doctor/rule-sdk/runtime'
 * fileKind('app.js') // 'script'
 * ```
 */
export function fileKind(
  filename: string,
  extensions?: PlatformAdapter['extensions'],
): FileKind {
  const ext = extname(filename).toLowerCase()
  const { scripts, styles, templates } = extensions ?? {}

  if (['.js', '.cjs', '.mjs', ...(scripts ?? [])].includes(ext)) {
    return 'script'
  }

  if (['.css', ...(styles ?? [])].includes(ext)) {
    return 'style'
  }

  if (templates?.includes(ext) === true) {
    return 'template'
  }

  return ext === '.json' ? 'json' : 'asset'
}
