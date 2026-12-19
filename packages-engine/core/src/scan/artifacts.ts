import { createRuleSession } from '@mp-doctor/rule-sdk/runtime'
import type { Reference, Report } from '@mp-doctor/types'
import { globSync } from 'tinyglobby'
import { REPORT_SCHEMA_VERSION } from '../../../../internal/report'
import type { ResolvedOptions } from '../config/resolve'
import { matchBaseline, writeBaseline } from '../diagnostics/baseline'
import {
  createFindingCollector,
  createLocationLookup,
} from '../diagnostics/collector'
import { applyFileRules, createLevelFilter } from '../diagnostics/file-rules'
import { summarize } from '../diagnostics/summary'
import { createFindingBuffer } from './deferred'
import { scanFile } from './files'
import type { IncrementalCache } from './incremental'
import { timed, type ScanProfile } from './profile'
import { createScanProject } from './project'

/**
 * Keep cached links private and export the graph only on explicit request.
 * @param references - Ordered edges from file visits and cache hits.
 * @param project - Report settings and cache for this scan.
 * @returns Optional references field for the public report.
 */
function exportedReferences(
  references: Reference[] | undefined,
  project: ReturnType<typeof createScanProject>,
) {
  if (!references || project.context.includeReferences !== true) {
    return {}
  }

  return {
    // Reference fields are scalar. Copy each edge once to isolate the private cache.
    references: project.cache
      ? references.map(edge => ({
          ...edge,
        }))
      : references,
  }
}

/**
 * Preserve the original exception identity, stack and cause without retaining past errors.
 */
const scanErrors = new WeakSet<object>()

/**
 * Identify failures during artifact traversal or baseline handling after input validation.
 * @param cause - Exception caught by the caller.
 * @returns Whether this core instance observed the exception during a scan.
 * @example
 * ```typescript
 * import { analyze, isScanError } from '@mp-doctor/core'
 * import { wechat } from '@mp-doctor/platform-wechat'
 * try {
 *   analyze(wechat, { outDir: 'build' })
 * } catch (cause) {
 *   if (isScanError(cause)) console.error('Scan failed')
 *   throw cause
 * }
 * ```
 */
export function isScanError(cause: unknown) {
  return typeof cause === 'object' && cause !== null && scanErrors.has(cause)
}

/**
 * Distinguish scan failures from invalid options and paths in CLI and batch runs.
 * @param options - Validated configuration for this platform.
 * @param cache - Optional incremental transaction owner.
 * @param profile - Optional file statistics collector.
 * @returns The completed report.
 */
export function scanArtifacts(
  options: ResolvedOptions,
  cache?: IncrementalCache,
  profile?: ScanProfile,
): Report {
  try {
    return scan(options, cache, profile)
  } catch (cause) {
    if (typeof cause === 'object' && cause !== null) {
      scanErrors.add(cause)

      throw cause
    }

    const error = new Error(String(cause), { cause })

    scanErrors.add(error)

    throw error
  }
}

/**
 * Create one rule session per scan and apply the baseline after processing all files.
 * @param options - Resolved options.
 * @param cache - Optional cache owned by the calling build plugin.
 * @param profile - Track how each selected file was processed.
 * @returns Report containing all findings and the failure status.
 */
function scan(
  options: ResolvedOptions,
  cache?: IncrementalCache,
  profile?: ScanProfile,
): Report {
  const { outDir, targets, platform } = options
  const { files, artifacts } = timed(profile, 'traversal', () =>
    selectFiles(outDir, options.exclude),
  )
  const state = cache?.begin(options, files, profile)
  const project = createScanProject(options, files, state, profile)
  const { findings, deferScript, resolve } = createFindingBuffer(
    artifacts,
    state,
  )
  const lookup = createLocationLookup(project, options, file =>
    session.owner(file),
  )
  const output = { options, findings, lookup }
  const levelFor = createLevelFilter(options, artifacts)
  const session = createRuleSession(
    options.adapter,
    {
      ...project.context,
      deferScript,
      isRuleEnabled: (id, file) => levelFor(file, id) !== 'off',
    },
    options.active,
    pkg => createFindingCollector({ file: pkg || '.', code: '', pkg }, output),
  )

  timed(profile, 'rules', () => session.start())

  for (const file of artifacts) {
    const outcome = scanFile(file, project, session, output)

    profile?.record(outcome)
  }

  timed(profile, 'rules', () => session.end())
  const { rejected, kept } = resolve()

  // Baseline matching mutates findings. Keep all cached entries private, including nested source locations.
  const copy = state ? structuredClone(kept) : kept
  const diagnostics = applyFileRules(copy, options, artifacts, levelFor)
  const { resolved, update } = matchBaseline(diagnostics.findings, options)
  const result = summarize(diagnostics.findings, resolved, options.failOn)

  // Adapter callbacks can still fail while evaluating package boundaries.
  const sizeAnalysis = timed(profile, 'dependencies', () =>
    project.sizes.finish(session),
  )

  if (update) {
    writeBaseline(update)
  }

  project.cache?.commit(rejected)

  return {
    schemaVersion: REPORT_SCHEMA_VERSION,
    files: artifacts.size,
    platform,
    targets,
    packages: Object.fromEntries(session.sizes),
    sizeAnalysis,
    ...exportedReferences(session.references, project),
    ...diagnostics,
    ...result,
  }
}

/**
 * Reuse the artifact index for ordered traversal unless exclusions narrow it.
 * @param outDir - Absolute build directory.
 * @param exclude - Optional globs skipped by visits and size accounting.
 * @returns Complete resolution index and ordered selected paths.
 */
function selectFiles(outDir: string, exclude?: string[]) {
  const glob = { cwd: outDir, dot: true, followSymbolicLinks: false }
  const files = new Set(globSync('**/*', glob).toSorted())
  const artifacts =
    exclude && exclude.length > 0
      ? new Set(globSync('**/*', { ...glob, ignore: exclude }).toSorted())
      : files

  if (!artifacts.size) {
    throw new Error(`No build artifacts to scan in ${outDir}`)
  }

  return {
    files,
    artifacts,
  }
}
