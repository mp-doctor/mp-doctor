import { readFileSync } from 'node:fs'

/**
 * Attach the source path to JSON syntax and report validation errors.
 * @param path - Saved JSON report path.
 * @param parse - Core parser for the requested report fields.
 * @returns Validated comparison data or static references.
 */
export function readReport<T>(path: string, parse: (value: unknown) => T): T {
  try {
    return parse(JSON.parse(readFileSync(path, 'utf8')))
  } catch (cause) {
    throw new Error(
      `Invalid report ${path}: ${cause instanceof Error ? cause.message : String(cause)}`,
      { cause },
    )
  }
}
