import type { Report } from '@mp-doctor/types'
import type { sarif } from './sarif'

/**
 * Serialize JSON and SARIF files with the same indentation and final newline.
 * @param value - Filtered report or SARIF document.
 * @returns JSON text ready to write to disk.
 */
export function formatJson(value: Report | ReturnType<typeof sarif>) {
  return `${JSON.stringify(value, null, 2)}\n`
}
