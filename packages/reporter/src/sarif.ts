import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  Finding,
  Location,
  Report,
  OutputOptions as Options,
} from '@mp-doctor/types'
import { version } from '../package.json'

/**
 * Make SARIF paths relative to the project root and encode each segment separately to preserve directory separators.
 * @param root - Project root directory.
 * @param file - Absolute path to the artifact or source file.
 * @param location - One-based line and column.
 * @returns SARIF physical location.
 */
function physical(root: string, file: string, location: Location) {
  const uri = relative(root, file)
    .replaceAll('\\', '/')
    .split('/')
    .map(encodeURIComponent)
    .join('/')

  return {
    artifactLocation: { uri: uri || '.' },
    region: { startLine: location.line, startColumn: location.column },
  }
}

/**
 * Resolve relative source paths from the adjacent source map's directory and fall back to the artifact for virtual URL schemes.
 * @param artifact - Absolute path to the build artifact.
 * @param source - Source location from the map.
 * @returns Source file accessible by a local path.
 */
function sourcePath(artifact: string, source: Location) {
  if (source.file.startsWith('file:')) {
    try {
      return fileURLToPath(source.file)
    } catch {
      return undefined
    }
  }

  if (/^[\w+.-]+:/.test(source.file)) {
    return undefined
  }

  return resolve(dirname(artifact), source.file)
}

/**
 * Resolve a generated location and its local source, if available.
 * @param item - Primary or related build position.
 * @param options - Build directory and SARIF root.
 * @returns Generated and mapped physical positions.
 */
function positions(item: Location & { source?: Location }, options: Options) {
  const file = resolve(options.outDir, item.file)
  const source = item.source && sourcePath(file, item.source)

  return {
    artifact: physical(options.root, file, item),
    mapped:
      source !== undefined && item.source
        ? physical(options.root, source, item.source)
        : undefined,
  }
}

/**
 * Number related locations after the generated primary artifact when present.
 * @param item - Diagnostic with optional cross-file evidence.
 * @param generated - Original build position when the primary result points to source.
 * @param options - Project paths.
 * @returns Consecutive SARIF locations in report order.
 */
function relatedPositions(
  item: Finding,
  generated: ReturnType<typeof physical> | undefined,
  options: Options,
) {
  const related = generated
    ? [
        {
          id: 1,
          physicalLocation: generated,
          message: { text: 'Build artifact' },
        },
      ]
    : []

  for (const entry of item.relatedLocations ?? []) {
    const { mapped, artifact } = positions(entry, options)

    related.push({
      id: related.length + 1,
      physicalLocation: mapped ?? artifact,
      message: { text: entry.message ?? 'Related location' },
    })
  }

  return related
}

/**
 * Use the source map to choose the primary location and retain the generated location for review.
 * @param item - Current match.
 * @param options - Path and baseline settings.
 * @returns SARIF result with severity, locations, and diagnostic metadata.
 */
function result(item: Finding, options: Options) {
  const { mapped, artifact } = positions(item, options)
  const related = relatedPositions(item, mapped ? artifact : undefined, options)
  const levels = { info: 'note', warn: 'warning', error: 'error' }

  return {
    ruleId: item.rule,
    level: levels[item.severity],
    message: { text: `${item.feature}. ${item.suggestion}` },
    locations: [{ physicalLocation: mapped ?? artifact }],
    ...(related.length && {
      relatedLocations: related,
    }),
    ...(options.baseline !== undefined && item.severity !== 'info'
      ? { baselineState: item.existing ? 'unchanged' : 'new' }
      : {}),
    properties: {
      status: item.status,
      support: item.support,
      guarded: item.guarded,
      confidence: item.confidence,
      package: item.package,
      dependency: item.dependency,
      phase: item.phase,
      polyfill: item.polyfill,
      url: item.url,
    },
  }
}

/**
 * Generate a SARIF 2.1.0 log and deduplicate rule descriptions by ID.
 * @param report - Diagnostics after baseline comparison.
 * @param options - Project root and build directory.
 * @returns Log ready to write to report.sarif.
 */
export function sarif(report: Report, options: Options) {
  const definitions = new Map(
    report.findings.map(item => [item.rule, item.suggestion]),
  )
  const rules = Array.from(definitions, ([id, text]) => ({
    id,
    shortDescription: { text },
  }))

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: { driver: { name: 'mp-doctor', version, rules } },
        columnKind: 'utf16CodeUnits',
        properties: {
          platform: report.platform,
          targets: report.targets,
          ...(report.ignores && { ignores: report.ignores }),
        },
        results: report.findings.map(item => result(item, options)),
      },
    ],
  }
}
