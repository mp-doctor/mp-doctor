import { createRequire } from 'node:module'
import { atLeast } from '@mp-doctor/rule-sdk/runtime'
import type {
  MpDoctorOptions,
  Targets,
  PlatformAdapter,
} from '@mp-doctor/types'
import type browserslist from 'browserslist'

/**
 * Use the lower bound of each version range and merge only results that map to known browser targets.
 * @param options - Queries and explicit versions.
 * @param root - Root directory for Browserslist config resolution.
 * @returns Minimum versions used for this scan.
 */
export function resolveTargets(options: MpDoctorOptions, root: string) {
  const targets: Targets = {}

  if (options.browserslist !== undefined) {
    // Explicit targets need no browser query data.
    const load: (id: 'browserslist') => typeof browserslist = createRequire(
      import.meta.url,
    )
    const query = load('browserslist')

    for (const browser of query(options.browserslist, { path: root })) {
      const match = /^(chrome|and_chr|ios_saf) (\d+(?:\.\d+)*)/.exec(browser)
      const minimum = match?.[2]

      if (minimum === undefined) {
        continue
      }

      const key = match?.[1] === 'ios_saf' ? 'ios' : 'chrome'
      const previous = targets[key]

      if (previous === undefined || atLeast(previous, minimum)) {
        targets[key] = minimum
      }
    }

    if (!Object.keys(targets).length) {
      throw new Error(
        'Browserslist query matched neither iOS Safari nor Chrome',
      )
    }
  }

  return {
    ...targets,
    ...options.targets,
  }
}

/**
 * Validate version fields for the current platform.
 * @param options - Project config to validate.
 * @param adapter - Selected platform.
 */
export function validateTargets(
  options: MpDoctorOptions,
  adapter: PlatformAdapter,
) {
  for (const key of Object.keys(options.targets ?? {})) {
    if (key !== 'ios' && key !== 'chrome' && key !== adapter.target) {
      throw new Error(`Unknown target ${key}`)
    }
  }
}
