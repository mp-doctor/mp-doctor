import type { createRuleSession } from '@mp-doctor/rule-sdk/runtime'
import { fileKind } from '@mp-doctor/rule-sdk/runtime'
import type { Finding, Reference, RuleFile } from '@mp-doctor/types'
import { mapLink } from '../../../../internal/source-map'
import {
  createFindingCollector,
  type CollectorOutput,
} from '../diagnostics/collector'
import { loadMap } from '../diagnostics/source-map'
import type { ScanCache } from './incremental'
import { timed } from './profile'
import type { createScanProject } from './project'

/**
 * Restore findings and dependency occurrences without spreading unbounded arrays.
 * @param cached - Results from the previous scan.
 * @param findings - Findings in scan order.
 * @param references - Optional project reference list.
 */
function appendResults(
  cached: NonNullable<ReturnType<ScanCache['restore']>>,
  findings: Finding[],
  references?: Reference[],
) {
  for (const item of cached.findings) {
    findings.push(item)
  }

  for (const item of cached.references ?? []) {
    references?.push(item)
  }
}

/**
 * Read artifact text and binary digests only if a visitor requests them.
 * @param filename - Build-relative path.
 * @param project - File readers for this scan.
 * @param metadata - File type, byte count and owner.
 * @returns File for rule hooks.
 */
function ruleFile(
  filename: string,
  project: ReturnType<typeof createScanProject>,
  metadata: Pick<RuleFile, 'kind' | 'size' | 'package'>,
): RuleFile {
  let text: string | undefined
  const binary = metadata.kind === 'asset'

  return {
    filename,
    ...metadata,
    // Size checks can finish without opening the artifact.
    get code() {
      return binary ? '' : (text ??= project.consume(filename))
    },
    ...(binary && { digest: () => project.digest(filename) }),
  }
}

/**
 * Scripts and styles can link a map even when there is no adjacent file.
 * @param kind - Artifact classification.
 * @param filename - Generated path.
 * @param files - Indexed build paths.
 * @returns Whether map resolution can produce a result.
 */
function mayHaveMap(
  kind: RuleFile['kind'],
  filename: string,
  files: ReadonlySet<string>,
) {
  return kind === 'script' || kind === 'style' || files.has(`${filename}.map`)
}

/**
 * Flag possible computed loads without treating them as resolved graph edges.
 * @param file - Visited artifact with lazy text access.
 * @returns Whether the load requires review before rewriting paths.
 */
function hasDynamicLoad(file: RuleFile) {
  return (
    (file.kind === 'template' || file.kind === 'style') &&
    /(?:\b(?:src|href|poster)\s*=|url\s*\()[^>\n)]*\{\{/.test(file.code)
  )
}

/**
 * Read a file and its source map from disk and process them in the shared scan session.
 * @param filename - Path relative to the build directory.
 * @param project - Artifact index and text reader.
 * @param session - Rule instances for the current project.
 * @param output - Report options and list of findings.
 * @returns The counter for the work performed on this selected file.
 */
export function scanFile(
  filename: string,
  project: ReturnType<typeof createScanProject>,
  session: ReturnType<typeof createRuleSession>,
  output: CollectorOutput,
): 'skippedFiles' | 'cacheHits' | 'analyzedFiles' {
  const { options, findings } = output
  const { cache } = project
  const kind = fileKind(filename, options.adapter.extensions)
  const hasMap = mayHaveMap(kind, filename, project.context.files)
  const shouldVisitFile =
    session.needsFile(kind) || (session.checksMaps && hasMap)
  const size = project.size(filename)
  const pkg = session.owner(filename)

  project.sizes.record({ file: filename, package: pkg, kind, bytes: size })

  if (!shouldVisitFile) {
    session.count(pkg, size)

    return 'skippedFiles'
  }

  const cached = session.requiresFullVisit
    ? undefined
    : cache?.restore(
        filename,
        kind,
        project.context.read,
        !!session.duplicateAssets,
      )

  if (cached) {
    session.count(pkg, size)
    project.release(filename)

    if (cached.dynamicLoad === true) {
      project.sizes.dynamic.add(filename)
    }

    appendResults(cached, findings, session.references)

    return 'cacheHits'
  }

  const file = ruleFile(filename, project, { kind, size, package: pkg })

  visit(file, project, session, output)

  return 'analyzedFiles'
}

/**
 * Visit an uncached artifact and preserve dynamic load hints alongside findings.
 * @param file - Lazy rule input.
 * @param project - Scan readers and cache.
 * @param session - Current rule session.
 * @param output - Diagnostic destination.
 */
function visit(
  file: RuleFile,
  project: ReturnType<typeof createScanProject>,
  session: ReturnType<typeof createRuleSession>,
  output: CollectorOutput,
) {
  const { filename, package: pkg } = file
  const { findings } = output
  const hasMap = mayHaveMap(file.kind, filename, project.context.files)

  recordBypass(project, session.requiresFullVisit, output)

  const start = findings.length
  const emit = createFindingCollector(
    {
      file: filename,
      get code() {
        return file.code
      },
      pkg,
      ...(hasMap && {
        readMap(invalid) {
          return artifactMap(project, file, invalid)
        },
      }),
    },
    output,
    session.checksMaps ? collect => session.dispatch(collect, file) : undefined,
  )

  timed(project.profile, 'rules', () => session.visit(file, emit))

  if (project.context.includeReferences === true && hasDynamicLoad(file)) {
    project.sizes.dynamic.add(filename)
  }

  project.cache?.save(
    filename,
    findings,
    start,
    project.sizes.dynamic.has(filename),
  )
}

/**
 * Record visits that bypass the per-file cache entirely.
 * @param project - Current readers and scan counters.
 * @param full - Whether a project rule needs the complete visit sequence.
 * @param output - Registered platform and settings.
 */
function recordBypass(
  project: ReturnType<typeof createScanProject>,
  full: boolean,
  output: CollectorOutput,
) {
  if (full) {
    project.profile?.miss('projectRule')
  } else if (!project.cache) {
    project.profile?.miss(
      output.options.adapter.cacheDependencies ? 'extension' : 'adapter',
    )
  }
}

/**
 * Defer reading a previously validated external map until a finding needs tracing.
 * @param project - Cache and readers for the current build.
 * @param file - Generated artifact with a possible map directive.
 * @param invalid - Error sink during eager validation.
 * @returns A map, a deferred lookup, or undefined when no map is available.
 */
function artifactMap(
  project: ReturnType<typeof createScanProject>,
  file: RuleFile,
  invalid?: (label: string) => void,
) {
  const { filename } = file
  const link = mapLink(filename, file.code)
  const { path } = link
  const { cache } = project

  if (
    invalid &&
    path !== undefined &&
    cache?.reuseMap(filename, path, project.context.read) === true
  ) {
    cache.dependOn(path)

    return () => loadMap(project, filename, link)
  }

  const map = loadMap(project, filename, link, invalid)

  if (map && path !== undefined) {
    cache?.validated(path)
  }

  return map
}
