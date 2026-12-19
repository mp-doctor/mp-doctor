/**
 * Narrow decoded manifest values to named fields.
 * @param value - Decoded JSON value.
 * @returns Whether the value is a JSON object.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Read optional manifest metadata without turning a syntax error into a dependency finding.
 * @param code - Manifest text without a BOM.
 * @returns Top-level fields or an empty record for invalid input.
 */
export function manifestFields(code: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(code)

    if (isRecord(value)) {
      return value
    }
  } catch {
    // Syntax diagnostics belong to the parser.
  }

  return {}
}
