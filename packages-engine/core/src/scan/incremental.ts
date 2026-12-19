import { syncResult } from '@mp-doctor/rule-sdk/runtime'
import type {
  FileKind,
  Finding,
  Reference,
  PlatformAdapter,
} from '@mp-doctor/types'
import type { ResolvedOptions } from '../config/resolve'
import type { ScanProfile } from './profile'
import { createVersionIndex, type FileVersion } from './versions'

/**
 * Inputs and diagnostics of one file before the baseline is applied.
 */
interface FileCacheEntry {
  /**
   * Ordered paths declared by the platform before analysis.
   */
  dependencies: readonly string[]
  /**
   * Paths discovered during resolution, including missing candidates. The
   * artifact, its source map and declared dependencies are checked separately.
   */
  candidates?: Set<string>
  /**
   * Findings shared only by internal scans and cloned before baseline comparison.
   */
  findings: readonly Finding[]
  /**
   * Static links resolved by the file visitor when graph collection was enabled.
   */
  references?: Reference[]
  /**
   * A nonliteral load may affect migration or asset sharing decisions.
   */
  dynamicLoad?: boolean
  /**
   * External map successfully parsed during this visit. Never retain the payload.
   */
  validatedMap?: string
}

/**
 * Most artifacts have no findings. Keep a single immutable empty list in the cache.
 */
const NO_FINDINGS: readonly Finding[] = Object.freeze([])

/**
 * Retain the latest build without syntax trees, scripts or embedded source maps.
 */
interface ScanSnapshot {
  /**
   * Adapter identity prevents reuse across platforms with the same name.
   */
  adapter: PlatformAdapter
  /**
   * Resolved settings that affect file diagnostics.
   */
  key: string
  /**
   * Metadata for selected files and any referenced exclusions.
   */
  versions: Map<string, FileVersion>
  /**
   * Reusable results in the current output directory.
   */
  entries: Map<string, FileCacheEntry>
}

/**
 * Keep a private snapshot across builds. Third-party rules can depend on visit order or arbitrary external state.
 * @returns A cache that begins a separate transaction for each scan.
 */
export function createIncrementalCache(): IncrementalCache {
  let last: ScanSnapshot | undefined

  function begin(
    options: ResolvedOptions,
    files: Set<string>,
    profile?: ScanProfile,
  ): ScanCache | undefined {
    const { adapter } = options

    if (
      !adapter.cacheDependencies ||
      options.plugins ||
      options.customRules?.some(rule => options.active.has(rule.id)) === true
    ) {
      last = undefined

      return undefined
    }

    const key = cacheKey(options)
    const previous =
      last?.adapter === adapter && last.key === key ? last : undefined
    const current: ScanSnapshot = {
      adapter,
      key,
      versions: new Map(),
      entries: new Map(),
    }

    return {
      ...createFileCache(current, previous, options, {
        files,
        profile,
        initial: last ? 'configuration' : 'cold',
      }),
      /**
       * Restored files may skip their analyzer and leave the export index incomplete.
       * @param file - Resolved build-relative script path.
       * @returns Whether a previous result could bypass the file visit.
       */
      mayRestore(file: string) {
        return previous?.entries.has(file) === true
      },
      /**
       * Remove provisional matches from the snapshot before reusing it on later builds.
       * @param rejected - Findings suppressed by exports discovered later in scan order.
       */
      commit(rejected: ReadonlySet<Finding>) {
        if (rejected.size) {
          for (const entry of current.entries.values()) {
            if (entry.findings.some(item => rejected.has(item))) {
              entry.findings = entry.findings.filter(
                item => !rejected.has(item),
              )
            }
          }
        }

        last = current
      },
    }
  }

  return {
    begin,
  }
}

/**
 * Validate the artifact and all inputs, including absent paths that now exist.
 * @param filename - Artifact whose source map path can be derived on demand.
 * @param entry - Declared dependencies and paths encountered during resolution.
 * @param unchanged - Check the path against the previous build.
 * @returns First changed input category, or undefined on a hit.
 */
function changedInput(
  filename: string,
  entry: FileCacheEntry,
  unchanged: (path: string) => boolean,
) {
  if (!unchanged(filename)) {
    return 'content'
  }

  if (!unchanged(`${filename}.map`)) {
    return 'sourceMap'
  }

  if (
    !entry.dependencies.every(unchanged) ||
    entry.candidates?.values().some(path => !unchanged(path)) === true
  ) {
    return 'dependency'
  }

  return undefined
}

/**
 * Record versions for existing inputs, including unread maps. The file scan
 * already recorded the artifact size before checking for a cache hit.
 * @param filename - Artifact being saved.
 * @param entry - Declared dependencies and paths encountered during resolution.
 * @param files - Complete artifact index.
 * @param size - Read or register the path's version.
 */
function recordInputs(
  filename: string,
  entry: FileCacheEntry,
  files: Set<string>,
  size: (path: string) => number,
) {
  function remember(path: string) {
    if (files.has(path)) {
      size(path)
    }
  }

  remember(`${filename}.map`)
  entry.dependencies.forEach(remember)
  entry.candidates?.forEach(remember)
}

/**
 * Duplicate groups depend on all selected assets, so only reuse their individual digests.
 * @param options - Resolved platform settings.
 * @param filename - Build-relative path.
 * @param kind - Artifact type.
 * @param compareAssets - Whether a rule needs the complete sequence of asset visits.
 * @returns Declared dependencies, or undefined to require a fresh visit.
 */
function cacheInputs(
  options: ResolvedOptions,
  filename: string,
  kind: FileKind,
  compareAssets: boolean,
) {
  if (kind === 'asset' && compareAssets) {
    return undefined
  }

  return syncResult(
    options.adapter.cacheDependencies?.(filename, kind),
    `Platform ${options.platform} cacheDependencies`,
  )
}

/**
 * Require exactly the same ordered dependencies before reusing a visit.
 * @param entry - Cached input paths.
 * @param dependencies - Current paths, absent when reuse is disabled.
 * @returns Whether the dependency declarations match.
 */
function sameInputs(
  entry: FileCacheEntry,
  dependencies: readonly string[] | undefined,
) {
  return (
    dependencies !== undefined &&
    entry.dependencies.length === dependencies.length &&
    dependencies.every((path, i) => entry.dependencies[i] === path)
  )
}

/**
 * Inputs shared by file visits during a single incremental build.
 */
interface CacheTransaction {
  /**
   * All paths available for resolution, including excluded files.
   */
  files: Set<string>
  /**
   * Current scan counters when profiling is enabled.
   */
  profile: ScanProfile | undefined
  /**
   * Reason for an absent compatible snapshot.
   */
  initial: 'cold' | 'configuration'
}

/**
 * Reuse only files whose declared inputs and recorded resolution candidates still match.
 * @param current - New build snapshot.
 * @param previous - Last compatible snapshot.
 * @param options - Resolved build options.
 * @param transaction - Indexed paths, cache counters and reason for a missing snapshot.
 * @returns Readers and callbacks for a synchronous scan in file order.
 */
function createFileCache(
  current: ScanSnapshot,
  previous: ScanSnapshot | undefined,
  options: ResolvedOptions,
  transaction: CacheTransaction,
) {
  const { files, profile, initial } = transaction
  const index = createVersionIndex(current, previous, options, files)
  let pending: FileCacheEntry | undefined

  function restore(
    filename: string,
    kind: FileKind,
    read: (file: string) => string,
    compareAssets: boolean,
  ) {
    const dependencies = cacheInputs(options, filename, kind, compareAssets)
    const entry = previous?.entries.get(filename)

    const reason = cacheMiss(previous, entry, initial, {
      filename,
      dependencies,
      unchanged: path => index.unchanged(path, read),
    })

    if (entry && !reason) {
      current.entries.set(filename, entry)

      return entry
    }

    if (reason) {
      profile?.miss(reason)
    }

    pending = dependencies && emptyEntry(dependencies)

    return undefined
  }

  function save(
    filename: string,
    findings: Finding[],
    start: number,
    dynamicLoad: boolean,
  ) {
    if (pending) {
      recordInputs(filename, pending, files, index.size)
      pending.dynamicLoad = dynamicLoad

      if (findings.length > start) {
        pending.findings = findings.slice(start)
      }

      current.entries.set(filename, pending)
      pending = undefined
    }
  }

  return {
    ...index,
    /**
     * Discard only the current file's pending entry.
     */
    skipFileCache() {
      pending = undefined
    },
    ...inputTracking(() => pending),
    ...mapValidation(previous, index.unchanged, () => pending),
    restore,
    save,
  }
}

/**
 * Cache operations for the current build, omitted for ordinary scans.
 */
export type ScanCache = ReturnType<typeof createFileCache> & {
  /**
   * Whether a cached visit may leave the export index incomplete.
   */
  mayRestore(file: string): boolean
  /**
   * Publish the completed scan after removing rejected provisional findings.
   */
  commit(rejected: ReadonlySet<Finding>): void
}

/**
 * Retain the last successful build across scans using the same analyzer instance.
 */
export interface IncrementalCache {
  /**
   * Start an isolated scan, or disable reuse for stateful extensions.
   */
  begin(
    options: ResolvedOptions,
    files: Set<string>,
    profile?: ScanProfile,
  ): ScanCache | undefined
}

/**
 * Include inputs that change stored diagnostics. Ignores and baselines run after restoration.
 * @param options - Validated scan configuration.
 * @returns Stable snapshot key within a platform instance.
 */
function cacheKey(options: ResolvedOptions) {
  const { outDir, targets, exclude, settings, maxPackageBytes } = options

  return JSON.stringify([
    outDir,
    targets,
    exclude,
    [...settings],
    options.overrides,
    maxPackageBytes,
    options.reportOptions?.includeReferences === true,
    options.includeSourceContext,
  ])
}

/**
 * Classify each visited file once, prioritizing platform restrictions over cold starts.
 * @param previous - Compatible snapshot, if any.
 * @param entry - Saved file diagnostics.
 * @param initial - Why no compatible snapshot exists.
 * @param input - Current path and dependency checks.
 * @returns First cache miss reason, or undefined to restore a valid entry.
 */
function cacheMiss(
  previous: ScanSnapshot | undefined,
  entry: FileCacheEntry | undefined,
  initial: 'cold' | 'configuration',
  input: {
    filename: string
    dependencies: readonly string[] | undefined
    unchanged: (path: string) => boolean
  },
) {
  const { filename, dependencies, unchanged } = input

  if (!dependencies) {
    return 'adapter'
  }

  if (!previous) {
    return initial
  }

  if (!entry) {
    return previous.versions.has(filename) ? 'uncacheable' : 'newFile'
  }

  return sameInputs(entry, dependencies)
    ? changedInput(filename, entry, unchanged)
    : 'dependency'
}

/**
 * Attach observed references and lookup candidates only during a cacheable visit.
 * @param current - Pending entry, cleared after saving or opting out of reuse.
 * @returns Hooks shared by the platform and the analyzer.
 */
function inputTracking(current: () => FileCacheEntry | undefined) {
  function recordReference(reference: Reference) {
    const entry = current()

    if (entry) {
      ;(entry.references ??= []).push(reference)
    }
  }

  function dependOn(path: string) {
    const entry = current()

    if (entry) {
      ;(entry.candidates ??= new Set()).add(path)
    }
  }

  return {
    recordReference,
    dependOn,
  }
}

/**
 * Reuse external map validation after a script or dependency edit. A new
 * diagnostic still loads the map for tracing, including requested excerpts.
 * @param previous - Compatible build snapshot.
 * @param unchanged - Check the linked map against its previous version.
 * @param current - Pending cache entry for the current visit.
 * @returns Operations for successful external map validation.
 */
function mapValidation(
  previous: ScanSnapshot | undefined,
  unchanged: ReturnType<typeof createVersionIndex>['unchanged'],
  current: () => FileCacheEntry | undefined,
) {
  function validated(path: string) {
    const entry = current()

    if (entry) {
      entry.validatedMap = path
    }
  }

  function reuseMap(
    filename: string,
    path: string,
    read: (file: string) => string,
  ) {
    if (
      previous?.entries.get(filename)?.validatedMap !== path ||
      !unchanged(path, read)
    ) {
      return false
    }

    validated(path)

    return true
  }

  return {
    reuseMap,
    validated,
  }
}

/**
 * Snapshot adapter inputs before hooks can mutate the returned array.
 * @param dependencies - Declared paths in resolution order.
 * @returns A pending entry sharing the empty finding list until needed.
 */
function emptyEntry(dependencies: readonly string[]): FileCacheEntry {
  return {
    dependencies: [...dependencies],
    findings: NO_FINDINGS,
  }
}
