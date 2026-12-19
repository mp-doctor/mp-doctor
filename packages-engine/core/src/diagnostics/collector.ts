import { Buffer } from 'node:buffer'
import type { TraceMap } from '@jridgewell/trace-mapping'
import { createArtifactLocator, locator } from '@mp-doctor/rule-sdk/runtime'
import type {
  Finding,
  MatchEmitter,
  RelatedLocation,
  RuleReport,
} from '@mp-doctor/types'
import { mapLink } from '../../../../internal/source-map'
import { compatibility } from '../compatibility/browser'
import type { ResolvedOptions } from '../config/resolve'
import type { createScanProject } from '../scan/project'
import { provenance } from './location'
import { loadMap } from './source-map'

/**
 * Guarded or supported features default to informational findings.
 * @param level - Severity declared by the rule.
 * @param guarded - Whether a guard protects this usage.
 * @param status - Support at the minimum target versions.
 * @returns Effective diagnostic severity.
 */
function defaultSeverity(
  level: Finding['severity'],
  guarded: boolean,
  status: Finding['status'],
) {
  return guarded || status === 'supported' ? 'info' : level
}

/**
 * Maximum snippet length in UTF-16 code units, including whitespace before trimming.
 */
const MAX_SNIPPET_LENGTH = 96

/**
 * Keep a short diagnostic excerpt independent of the original build artifact.
 * @param code - Generated file contents.
 * @param offset - Match offset in UTF-16 code units.
 * @returns Trimmed source text with the original code units, even at a split surrogate pair.
 */
function snippet(code: string, offset: number) {
  // Exclude embedded map payloads from the generated excerpt and baseline fingerprint.
  const text = code
    .slice(offset, offset + MAX_SNIPPET_LENGTH)
    .replace(
      /(?:\/\/[#@]|\/\*[#@])\s*sourceMappingURL\s*=\s*data:[^\r\n]*/i,
      '',
    )
    .trim()

  // V8 can retain the entire source through a sliced string in the report or build cache.
  // Copy as UTF-16 because a UTF-8 round trip would replace an unmatched surrogate.
  return code.length > MAX_SNIPPET_LENGTH
    ? Buffer.from(text, 'utf16le').toString('utf16le')
    : text
}

/**
 * Resolve cross-file positions lazily. Reuse source maps for consecutive lookups
 * and register both inputs for incremental invalidation during a file visit.
 * @param project - Indexed build files and readers for this scan.
 * @param options - Active platform extensions.
 * @param owner - Subpackage lookup shared with file visits.
 * @returns Location, source mapping, and snippet context for one artifact.
 */
export function createLocationLookup(
  project: ReturnType<typeof createScanProject>,
  options: ResolvedOptions,
  owner: (file: string) => string,
) {
  const { files } = project.context
  const resolve = createArtifactLocator(
    files,
    project.consume,
    options.adapter.extensions,
  )
  let previous: string | undefined
  let previousPath: string | undefined
  let map: TraceMap | undefined

  return (file: string, offset: number) => {
    const { location, code } = resolve(file, offset)

    project.cache?.dependOn(file)

    if (previous !== file) {
      const link = mapLink(file, code)

      previousPath = link.path
      map = loadMap(project, file, link)
      previous = file
    } else if (previousPath !== undefined) {
      project.cache?.dependOn(previousPath)
    }

    return {
      location,
      code,
      pkg: owner(file),
      map,
    }
  }
}

/**
 * Output shared by package, project and file collectors during one scan.
 */
export interface CollectorOutput {
  /**
   * Active rules, severity settings and compatibility targets.
   */
  options: ResolvedOptions
  /**
   * Ordered diagnostics before baseline matching.
   */
  findings: Finding[]
  /**
   * Checked position and provenance lookup for explicitly named files.
   */
  lookup: ReturnType<typeof createLocationLookup>
}

/**
 * Map additional positions with each artifact's own source map.
 * @param entries - Ordered offsets submitted by the rule.
 * @param lookup - Resolve the indexed artifact.
 * @returns One-based positions without internal offsets or source text.
 */
function relatedPositions(
  entries: NonNullable<RuleReport['relatedLocations']>,
  lookup: CollectorOutput['lookup'],
) {
  return entries.map(item => {
    const { location, map } = lookup(item.file, item.offset)
    const { source } = provenance(map, location)
    const result: RelatedLocation = location

    if (source) {
      result.source = source
    }

    if (item.message !== undefined) {
      result.message = item.message
    }

    return result
  })
}

/**
 * Create a per-file collector that normalizes locations, origins, and rule severities.
 * @param context - Generated file contents and source map reader.
 * @param output - Scan options, finding buffer and cross-file lookup.
 * @param dispatch - Forward source map errors to rules subscribed to parse events.
 * @returns Recording function shared by the analyzers.
 */
export function createFindingCollector(
  context: {
    file: string
    code: string
    pkg: string
    readMap?: (
      invalid?: (label: string) => void,
    ) => TraceMap | (() => TraceMap | undefined) | undefined
  },
  output: CollectorOutput,
  dispatch?: (emit: MatchEmitter) => MatchEmitter,
): MatchEmitter {
  const { file, pkg, readMap } = context
  let locate: ReturnType<typeof locator> | undefined
  let map: TraceMap | (() => TraceMap | undefined) | undefined

  function local(offset: number) {
    if (!locate && !dispatch) {
      map = readMap?.()
    }

    if (typeof map === 'function') {
      map = map()
    }

    const { code } = context

    locate ??= locator(code)

    return {
      location: { file, ...locate(offset) },
      code,
      pkg,
      map,
    }
  }

  const emit = recordFindings(output, local)

  // When rules subscribe to parse errors, validate the source map first to report errors before file hooks run.
  if (dispatch && readMap) {
    map = readMap(label => {
      const feature = `Invalid source map ${label}`
      const send = dispatch(emit)

      send('parse/error', 0, { feature })
      // Let structural checks skip maps already rejected by the parser.
      send('parse/source-map', 0, { feature })
    })
  }

  return emit
}

/**
 * Prefer documented compatibility and use observations only at the sampled target.
 * @param options - Selected adapter and base library target.
 * @param rule - Stable JavaScript rule ID.
 * @param mdn - Optional browser compatibility entry.
 * @param minimum - Published requirement, including explicitly unavailable globals.
 * @returns Support data with no inferred minimum for observed results.
 */
function ruleSupport(
  options: ResolvedOptions,
  rule: string,
  mdn?: string,
  minimum?: string | false,
) {
  const { adapter, targets } = options
  const key = adapter.target

  if (minimum === undefined && key !== undefined) {
    const sdk = targets[key]
    const status =
      sdk === undefined ? undefined : adapter.host?.globalSamples?.[sdk]?.[rule]

    if (status === 'supported' || status === 'unsupported') {
      return {
        ...compatibility(mdn, targets, key, { sampled: status }),
        confidence: 'medium' as const,
      }
    }
  }

  return compatibility(mdn, targets, key, minimum)
}

/**
 * Normalize rule metadata and positions before a diagnostic enters the scan buffer.
 * @param output - Options and findings for the current scan.
 * @param local - Position lookup bound to the current artifact or package root.
 * @returns Collector for matches submitted during synchronous hooks.
 */
function recordFindings(
  output: CollectorOutput,
  local: (offset: number) => ReturnType<CollectorOutput['lookup']>,
): MatchEmitter {
  const { options, findings, lookup } = output

  return (rule, offset, details = {}) => {
    const active = options.active.get(rule)

    if (!active) {
      return
    }

    const { rule: definition, setting } = active
    const { description, suggestion } = definition.meta
    const {
      file: target,
      mdn = definition.meta.mdn,
      relatedLocations,
      feature = description,
      guarded = false,
      confidence = 'high',
      minimum,
      ...extra
    } = details
    const compat = ruleSupport(options, rule, mdn, minimum)

    const primary =
      target === undefined ? local(offset) : lookup(target, offset)
    const severity = setting.autoDowngrade
      ? defaultSeverity(setting.level, guarded, compat.status)
      : setting.level

    findings.push({
      ...primary.location,
      confidence,
      ...compat,
      rule,
      feature,
      guarded,
      severity,
      suggestion,
      snippet: snippet(primary.code, offset),
      package: primary.pkg,
      existing: false,
      ...provenance(
        primary.map,
        primary.location,
        options.includeSourceContext,
      ),
      ...(relatedLocations && {
        relatedLocations: relatedPositions(relatedLocations, lookup),
      }),
      ...extra,
    })
  }
}
