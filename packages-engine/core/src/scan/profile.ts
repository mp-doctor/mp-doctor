import type { CacheMissReason, ScanStats, ScanTimings } from '@mp-doctor/types'

/**
 * Time nested work exclusively so a lazy read during parsing is charged only once.
 * @returns Per-build counters and a synchronous phase timer.
 */
export function createProfile() {
  const start = performance.now()
  const stats: ScanStats = {
    durationMs: 0,
    cacheHits: 0,
    cacheHitRate: 0,
    cacheMisses: {},
    analyzedFiles: 0,
    skippedFiles: 0,
    timings: {
      traversal: 0,
      read: 0,
      parse: 0,
      rules: 0,
      dependencies: 0,
      report: 0,
    },
  }
  let nested = 0

  function measure<T>(phase: keyof ScanTimings, run: () => T): T {
    const parent = nested
    const before = performance.now()

    nested = 0

    try {
      return run()
    } finally {
      const elapsed = performance.now() - before

      stats.timings[phase] += Math.max(0, elapsed - nested)
      nested = parent + elapsed
    }
  }

  return {
    measure,
    miss(reason: CacheMissReason) {
      stats.cacheMisses[reason] = (stats.cacheMisses[reason] ?? 0) + 1
    },
    record(outcome: 'analyzedFiles' | 'cacheHits' | 'skippedFiles') {
      stats[outcome]++
    },
    finish() {
      stats.durationMs = performance.now() - start
      stats.cacheHitRate =
        stats.cacheHits / (stats.cacheHits + stats.analyzedFiles || 1)

      return stats
    },
  }
}

/**
 * Instrumentation shared by cache, file readers and rule execution.
 */
export type ScanProfile = ReturnType<typeof createProfile>

/**
 * Run ordinary scans without timing overhead.
 * @param profile - Incremental scan instrumentation when requested.
 * @param phase - Counter for this operation.
 * @param run - Synchronous operation, including any nested phases.
 * @returns The operation's original result.
 */
export function timed<T>(
  profile: ScanProfile | undefined,
  phase: keyof ScanTimings,
  run: () => T,
) {
  return profile ? profile.measure(phase, run) : run()
}
