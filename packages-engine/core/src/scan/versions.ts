import { hash } from 'node:crypto'
import { type BigIntStats, statSync } from 'node:fs'
import { join } from 'node:path'
import type { ResolvedOptions } from '../config/resolve'

/**
 * File identity and timestamps are checked before reading previously analyzed text.
 */
export type FileVersion = Pick<
  BigIntStats,
  'dev' | 'ino' | 'size' | 'mtimeNs' | 'ctimeNs'
> & {
  /**
   * Digest of the normalized text, omitted for paths only checked for existence.
   */
  digest?: string
  /**
   * Digest of unmodified bytes, independent of text decoding and BOM stripping.
   */
  binaryDigest?: string
  /**
   * Normalized small manifest when the per-build text budget permits.
   */
  manifest?: string
}

/**
 * Metadata shared by the current and previous build indexes.
 */
interface VersionIndex {
  /**
   * File identity, cached digests and optional manifest text by artifact path.
   */
  versions: Map<string, FileVersion>
}

/**
 * Cache each selected file's metadata on its first lookup.
 * @param current - Snapshot being populated.
 * @param outDir - Absolute build directory.
 * @returns A version lookup by build-relative path.
 */
function versionReader(current: VersionIndex, outDir: string) {
  return function version(path: string): FileVersion {
    const known = current.versions.get(path)

    if (known) {
      return known
    }

    const { dev, ino, size, mtimeNs, ctimeNs } = statSync(join(outDir, path), {
      bigint: true,
    })
    const entry = { dev, ino, size, mtimeNs, ctimeNs }

    current.versions.set(path, entry)

    return entry
  }
}

/**
 * Check each path at most once, even when many consumers share the same dependency.
 * @param current - Snapshot being built.
 * @param previous - Last successful scan with matching settings.
 * @param options - Resolved output path.
 * @param files - Complete artifact index, including excluded dependencies.
 * @returns File size, text registration and change detection helpers.
 */
export function createVersionIndex(
  current: VersionIndex,
  previous: VersionIndex | undefined,
  options: ResolvedOptions,
  files: Set<string>,
) {
  const matches = new Map<string, boolean>()

  const version = versionReader(current, options.outDir)
  const manifests = manifestCache(previous, version)

  function unchanged(path: string, read: (file: string) => string) {
    const known = matches.get(path)

    if (known !== undefined) {
      return known
    }

    const old = previous?.versions.get(path)

    if (!files.has(path)) {
      return !old
    }

    if (!old) {
      matches.set(path, false)

      return false
    }

    const next = version(path)

    if (old.size !== next.size) {
      matches.set(path, false)

      return false
    }

    const untouched = hasSameMetadata(old, next)

    if (old.digest !== undefined && next.digest === undefined) {
      if (untouched) {
        next.digest = old.digest
      } else {
        // A bundler may rewrite identical text. Reading registers the digest for this build.
        read(path)
      }
    }

    const same =
      old.digest === undefined ? untouched : old.digest === next.digest

    matches.set(path, same)

    return same
  }

  return {
    size: (path: string) => Number(version(path).size),
    record: manifests.record,
    manifest: manifests.restore,
    unchanged,
    assetDigest(path: string, readDigest: () => string) {
      const next = version(path)
      const old = previous?.versions.get(path)

      next.binaryDigest ??=
        old?.binaryDigest !== undefined &&
        old.size === next.size &&
        hasSameMetadata(old, next)
          ? old.binaryDigest
          : readDigest()

      return next.binaryDigest
    },
  }
}

/**
 * Compare identity and timestamps after checking the byte count.
 * @param old - Previous build metadata.
 * @param next - Current metadata, with nanosecond timestamps to distinguish rapid edits.
 * @returns Whether the previous digest can be reused without reading the file.
 */
function hasSameMetadata(old: FileVersion, next: FileVersion) {
  return (
    old.dev === next.dev &&
    old.ino === next.ino &&
    old.mtimeNs === next.mtimeNs &&
    old.ctimeNs === next.ctimeNs
  )
}

/**
 * Reserve at most one MiB of UTF-16 payload per snapshot for small JSON reads.
 * Keep large manifests and generated data out of the cache.
 */
const MANIFEST_BUDGET = 512 * 1024

/**
 * Limit each cached manifest to one KiB of UTF-16 payload.
 */
const MANIFEST_LIMIT = 512

/**
 * Reuse manifest text independently of diagnostic reuse. Platform checks still
 * inspect JSON on each build because the page and component indexes can change.
 * @param previous - Last compatible build.
 * @param version - Read the current file identity and timestamps once.
 * @returns Text cache scoped to one build transaction.
 */
function manifestCache(
  previous: VersionIndex | undefined,
  version: (path: string) => FileVersion,
) {
  let remaining = MANIFEST_BUDGET

  function record(path: string, code: string) {
    const next = version(path)

    next.digest = hash('sha256', code)
    remember(path, next, code)
  }

  function remember(path: string, next: FileVersion, code: string) {
    if (
      code.length <= MANIFEST_LIMIT &&
      code.length <= remaining &&
      path.endsWith('.json') &&
      next.manifest === undefined
    ) {
      remaining -= code.length
      Object.assign(next, { manifest: code })
    }
  }

  function restore(path: string) {
    if (!path.endsWith('.json')) {
      return undefined
    }

    const old = previous?.versions.get(path)

    if (old?.manifest === undefined || old.digest === undefined) {
      return undefined
    }

    const next = version(path)

    if (next.size !== old.size || !hasSameMetadata(old, next)) {
      return undefined
    }

    next.digest = old.digest
    remember(path, next, old.manifest)

    return old.manifest
  }

  return {
    record,
    restore,
  }
}
