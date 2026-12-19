import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Finding } from '@mp-doctor/types'
import * as v from 'valibot'
import { literalRecord } from '../../../../internal/validation'
import type { ResolvedOptions } from '../config/resolve'

/**
 * Occurrence counts are nonnegative integers in both baseline formats.
 */
const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0))

/**
 * Number of occurrences by diagnostic fingerprint for one platform.
 */
const countsSchema = literalRecord(count)

/**
 * Version 1 predates the second built-in platform. Retain its fingerprints under the original platform.
 * @param path - Baseline file.
 * @returns Independent fingerprint counts keyed by platform ID.
 */
function readBaseline(path: string) {
  const data = v.parse(
    v.variant('version', [
      v.object({ version: v.literal(1), counts: countsSchema }),
      v.object({
        version: v.literal(2),
        platforms: literalRecord(countsSchema),
      }),
    ]),
    JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')),
  )

  return data.version === 1
    ? new Map([['mp-weixin', data.counts]])
    : new Map(Object.entries(data.platforms))
}

/**
 * Omit generated line and column numbers and nearby statements to reduce sensitivity to blank lines and minification.
 * @param item - Current finding.
 * @returns A stable fingerprint based on the rule and source location.
 */
export function fingerprint(item: Finding) {
  const fragment = item.snippet.split(/[;\n}]/, 1)[0]?.replace(/\s+/g, '')
  const key = [
    item.rule,
    item.feature,
    item.source?.file ?? item.file,
    fragment,
  ]

  return createHash('sha256').update(JSON.stringify(key)).digest('hex')
}

/**
 * Consume one stored occurrence per match or accumulate fresh counts for the active platform.
 * @param findings - Diagnostics in scan order.
 * @param counts - Mutable fingerprint counters for this platform.
 * @param update - Whether to save all current risks as existing.
 */
function markFindings(
  findings: Finding[],
  counts: Map<string, number>,
  update: boolean,
) {
  for (const item of findings) {
    if (item.severity === 'info') {
      continue
    }

    const key = fingerprint(item)
    const remaining = counts.get(key) ?? 0

    if (update) {
      counts.set(key, remaining + 1)
      item.existing = true
    } else {
      item.existing = remaining > 0

      if (item.existing) {
        counts.set(key, remaining - 1)
      }
    }
  }
}

/**
 * Mark warning and error occurrences in scan order. Updating records each current risk as existing.
 * @param findings - Report-owned diagnostics, isolated from the incremental cache.
 * @param options - Baseline path, selected platform and update mode.
 * @returns Resolved occurrence count and the new counts when updating.
 */
export function matchBaseline(
  findings: Finding[],
  { baseline, updateBaseline, platform }: ResolvedOptions,
) {
  if (baseline === undefined) {
    return {
      resolved: 0,
    }
  }

  // Read before updating so scans of other platforms retain their own history.
  const platforms =
    updateBaseline === true && !existsSync(baseline)
      ? new Map<string, Record<string, number>>()
      : readBaseline(baseline)
  const counts = new Map(
    updateBaseline === true
      ? []
      : Object.entries(platforms.get(platform) ?? {}),
  )

  markFindings(findings, counts, updateBaseline === true)

  if (updateBaseline === true) {
    platforms.set(platform, Object.fromEntries(counts))

    return {
      resolved: 0,
      update: { path: baseline, platforms },
    }
  }

  let resolved = 0

  for (const remaining of counts.values()) {
    resolved += remaining
  }

  return {
    resolved,
  }
}

/**
 * Persist a versioned baseline after matching all current findings.
 * @param update - Output path and complete platform table.
 */
export function writeBaseline({
  path,
  platforms,
}: {
  path: string
  platforms: ReadonlyMap<string, Record<string, number>>
}) {
  mkdirSync(dirname(path), { recursive: true })
  const data = { version: 2, platforms: Object.fromEntries(platforms) }

  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`)
}
