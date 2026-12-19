import { hash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createAnalyzer } from '@mp-doctor/rules'
import type { PlatformContext } from '@mp-doctor/types'
import type { ResolvedOptions } from '../config/resolve'
import type { ScanCache } from './incremental'
import { timed, type ScanProfile } from './profile'
import { createSizeAnalysis } from './sizes'

/**
 * Expose resolved options and restrict file access to indexed build artifacts.
 * @param options - Options for this scan.
 * @param files - All build files, including excluded manifests and dependency targets.
 * @param cache - Cache transaction for this scan, if reuse is enabled.
 * @param profile - Optional per-build phase counters.
 * @returns Project context shared by the platform and analyzers.
 */
export function createScanProject(
  options: ResolvedOptions,
  files: Set<string>,
  cache?: ScanCache,
  profile?: ScanProfile,
) {
  const { outDir } = options
  const { read, consume, release } = artifactReader(
    outDir,
    files,
    cache,
    profile,
  )
  const includeReferences = options.reportOptions?.includeReferences === true
  const sizes = createSizeAnalysis(files, options.reportOptions)
  const context: PlatformContext = {
    ...sizes.hooks,
    ...(profile && { measure: profile.measure }),
    files,
    targets: options.targets,
    includeReferences,
    referenceAnalyzer: createAnalyzer,
    ...(includeReferences &&
      cache && { recordReference: cache.recordReference }),
    maxPackageBytes: options.maxPackageBytes,
    options: id => options.execution.get(id)?.options,
    read,
    ...(cache && {
      dependOn: cache.dependOn,
      skipFileCache: cache.skipFileCache.bind(cache),
    }),
  }

  return {
    context,
    profile,
    includeSourceContext: options.includeSourceContext,
    consume,
    cache,
    sizes,
    digest: (filename: string) => assetDigest(outDir, filename, cache, profile),
    release,
    size(filename: string) {
      return cache?.size(filename) ?? statSync(join(outDir, filename)).size
    },
  }
}

/**
 * Reuse binary content digests when the asset version is unchanged.
 * @param outDir - Absolute build directory.
 * @param filename - Indexed asset path.
 * @param cache - Incremental file cache when enabled.
 * @param profile - Optional per-build read timer.
 * @returns SHA-256 of the original bytes.
 */
function assetDigest(
  outDir: string,
  filename: string,
  cache?: ScanCache,
  profile?: ScanProfile,
) {
  const readDigest = () =>
    hash(
      'sha256',
      timed(profile, 'read', () => readFileSync(join(outDir, filename))),
    )

  return cache?.assetDigest(filename, readDigest) ?? readDigest()
}

/**
 * Share pending text with forward lookups and release it after file visits.
 * @param outDir - Build directory.
 * @param files - Indexed artifact paths.
 * @param cache - Optional digest sink.
 * @param profile - Optional read timer.
 * @returns Scoped readers without persistent source text.
 */
function artifactReader(
  outDir: string,
  files: Set<string>,
  cache?: ScanCache,
  profile?: ScanProfile,
) {
  const pendingTextByFile = new Map<string, string>()

  function read(file: string) {
    if (!files.has(file)) {
      return ''
    }

    const saved = pendingTextByFile.get(file) ?? cache?.manifest(file)

    if (saved !== undefined) {
      return saved
    }

    const code = timed(profile, 'read', () =>
      readFileSync(join(outDir, file), 'utf8'),
    ).replace(/^\uFEFF/, '')

    cache?.record(file, code)

    // Map assets have no subsequent text visit to release their potentially large payloads.
    if (!file.endsWith('.map')) {
      pendingTextByFile.set(file, code)
    }

    return code
  }

  // Platform setup and dependency lookups may read files early. Release the text once the main scan consumes it.
  function consume(file: string) {
    const code = read(file)

    pendingTextByFile.delete(file)

    return code
  }

  return {
    read,
    consume,
    release: (filename: string) => pendingTextByFile.delete(filename),
  }
}
