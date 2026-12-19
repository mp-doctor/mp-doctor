/**
 * Scan JSON and the data embedded in offline HTML use the same schema.
 */
export const REPORT_SCHEMA_VERSION = 1

/**
 * An absent version identifies legacy reports. Reject explicit unknown versions before reading fields.
 * @param value - Decoded JSON or an in-memory report.
 */
export function checkReportVersion(value: unknown) {
  if (
    typeof value === 'object' &&
    value !== null &&
    'schemaVersion' in value &&
    value.schemaVersion !== REPORT_SCHEMA_VERSION
  ) {
    throw new Error(
      `Unsupported report schemaVersion. Expected ${REPORT_SCHEMA_VERSION} or an unversioned report.`,
    )
  }
}

/**
 * Share output names between path validation and the report writer.
 */
export const REPORT_FILES = {
  /**
   * Machine-readable scan snapshot.
   */
  json: 'report.json',
  /**
   * Static analysis results for code scanning tools.
   */
  sarif: 'report.sarif',
  /**
   * Markdown repair instructions.
   */
  prompt: 'prompt.md',
  /**
   * Standalone browser report.
   */
  html: 'index.html',
} as const
