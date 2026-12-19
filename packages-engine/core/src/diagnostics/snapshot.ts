import type { Reference, ReportSnapshot, RuleId } from '@mp-doctor/types'
import * as v from 'valibot'
import { buildMetadata } from '../../../../internal/build-metadata'
import {
  checkReportVersion,
  REPORT_SCHEMA_VERSION,
} from '../../../../internal/report'
import {
  dictionary,
  literalRecord,
  recordOf,
} from '../../../../internal/validation'

/**
 * Counts and byte measurements in saved JSON reports.
 */
const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0))

/**
 * Keep only the fields used to summarize an individual optimization.
 */
const action = {
  status: v.exactOptional(v.picklist(['recommended', 'review', 'blocked'])),
  files: v.pipe(v.array(v.string()), v.minLength(1)),
  estimatedBytes: count,
}

/**
 * Comparison indexes each inventory by its unique file path or dependency name.
 * Reject duplicate keys before later measurements can overwrite earlier ones.
 */
const inventory = v.object({
  duplicateBytes: v.exactOptional(count),
  recommendations: v.exactOptional(
    v.array(
      v.variant('scope', [
        v.object({
          ...action,
          scope: v.literal('total'),
          kind: v.literal('deduplicate'),
        }),
        v.object({
          ...action,
          scope: v.literal('main'),
          kind: v.picklist(['move-file', 'move-dependency']),
          target: v.string(),
          dependency: v.exactOptional(v.string()),
          dependencies: v.exactOptional(v.array(v.string())),
        }),
      ]),
    ),
  ),
  fileSizes: v.exactOptional(
    v.pipe(
      v.array(
        v.object({ file: v.pipe(v.string(), v.nonEmpty()), bytes: count }),
      ),
      v.check(
        items => new Set(items.map(item => item.file)).size === items.length,
        'Duplicate file path',
      ),
    ),
  ),
  dependencies: v.exactOptional(
    v.pipe(
      v.array(
        v.object({ name: v.pipe(v.string(), v.nonEmpty()), bytes: count }),
      ),
      v.check(
        items => new Set(items.map(item => item.name)).size === items.length,
        'Duplicate dependency name',
      ),
    ),
  ),
})

/**
 * Source and generated locations use one-based coordinates.
 */
const location = {
  file: v.string(),
  line: v.pipe(count, v.minValue(1)),
  column: v.pipe(count, v.minValue(1)),
}

/**
 * Compatibility states stored in diagnostics and per-target entries.
 */
const support = v.picklist(['supported', 'unsupported', 'partial', 'unknown'])

/**
 * Validate the comparison inputs and retain optional finding details for JSON output.
 */
const snapshot = v.object({
  build: v.exactOptional(v.pipe(dictionary, buildMetadata)),
  schemaVersion: v.exactOptional(v.literal(REPORT_SCHEMA_VERSION)),
  platform: v.pipe(v.string(), v.nonEmpty()),
  files: count,
  targets: recordOf(v.string()),
  packages: literalRecord(count),
  sizeAnalysis: v.exactOptional(v.pipe(dictionary, inventory)),
  findings: v.array(
    v.looseObject({
      ...location,
      source: v.exactOptional(v.object(location)),
      messageId: v.exactOptional(v.string()),
      dependency: v.exactOptional(v.string()),
      url: v.exactOptional(v.string()),
      phase: v.exactOptional(
        v.picklist(['module', 'app-launch', 'page-load', 'function']),
      ),
      relatedLocations: v.exactOptional(
        v.array(
          v.object({
            ...location,
            source: v.exactOptional(v.object(location)),
            message: v.exactOptional(v.string()),
          }),
        ),
      ),
      polyfill: v.exactOptional(
        v.object({
          module: v.string(),
          loaded: v.boolean(),
          requiredBy: v.array(v.picklist(['ios', 'chrome'])),
        }),
      ),
      rule: v.custom<RuleId>(
        value => typeof value === 'string' && /^[^/]+\/.+$/u.test(value),
      ),
      feature: v.string(),
      severity: v.picklist(['warn', 'error', 'info']),
      snippet: v.string(),
      sourceSnippet: v.exactOptional(v.string()),
      guarded: v.boolean(),
      existing: v.boolean(),
      package: v.string(),
      suggestion: v.string(),
      status: support,
      confidence: v.picklist(['high', 'medium']),
      support: v.pipe(
        dictionary,
        v.record(
          v.string(),
          v.object({ status: support, version: v.nullable(v.string()) }),
        ),
      ),
    }),
  ),
})

/**
 * Check graph data independently of findings and display filters.
 */
const references = v.array(
  v.object({
    from: v.string(),
    to: v.string(),
    kind: v.picklist([
      'import',
      'require',
      'component',
      'template',
      'style',
      'asset',
      'route',
    ]),
    offset: count,
  }),
)

/**
 * Validate comparison fields independently of display summaries and optional graph data.
 * @param value - Decoded scan report.
 * @returns The fields used by compareReports, including any complete size inventories.
 * @example
 * ```typescript
 * import { parseReportSnapshot } from '@mp-doctor/core'
 * const saved = parseReportSnapshot({ platform: 'demo', files: 0, targets: {}, packages: {}, findings: [] })
 * console.log(saved.files) // 0
 * ```
 */
export function parseReportSnapshot(value: unknown): ReportSnapshot {
  checkReportVersion(value)
  const result = v.safeParse(snapshot, value, { abortEarly: true })

  if (!result.success) {
    const [issue] = result.issues

    throw new Error(`${v.getDotPath(issue) ?? 'report'}: ${issue.message}`)
  }

  return result.output
}

/**
 * Read graph data without requiring unrelated findings or size inventories.
 * @param value - Decoded scan report with static references enabled.
 * @returns Validated edges in scan order.
 * @example
 * ```typescript
 * import { parseReportReferences } from '@mp-doctor/core'
 * const edges = parseReportReferences({ schemaVersion: 1, references: [] })
 * console.log(edges.length) // 0
 * ```
 */
export function parseReportReferences(value: unknown): Reference[] {
  checkReportVersion(value)
  const result = v.safeParse(v.object({ references }), value, {
    abortEarly: true,
  })

  if (!result.success) {
    throw new Error(
      'Missing or invalid references. Generate the report with --include-references.',
    )
  }

  return result.output.references
}
