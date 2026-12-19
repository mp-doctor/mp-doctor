import { readFileSync, writeFileSync } from 'node:fs'
import * as v from 'valibot'

/**
 * Refresh one reviewed directory while retaining snapshots from other platforms.
 * @param platform - Directory being refreshed.
 * @param names - All discovered calls, including those without thresholds.
 */
export function saveCatalog(platform: string, names: Iterable<string>) {
  const file = new URL('./catalog.json', import.meta.url)
  const catalog = v.parse(
    v.record(v.string(), v.array(v.string())),
    JSON.parse(readFileSync(file, 'utf8')),
  )

  catalog[platform] = [...new Set(names)].toSorted()
  writeFileSync(file, `${JSON.stringify(catalog, null, 2)}\n`)
}
