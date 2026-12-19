import { readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import * as v from 'valibot'

/**
 * Offline requirements for host methods and native template features.
 */
const schema = v.object({
  apis: v.record(v.string(), v.string()),
  components: v.record(v.string(), v.string()),
})

/**
 * Return a successful response or stop before any offline data is replaced.
 * @param url - Public documentation page or index.
 * @param retries - Remaining attempts for temporary response failures.
 * @returns Response ready to parse as HTML or JSON.
 */
export async function download(url: URL, retries = 2): Promise<Response> {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) })

  // Public documentation hosts sometimes return temporary errors during a refresh.
  if (retries > 0 && (response.status >= 500 || response.status === 429)) {
    await response.body?.cancel()
    await delay(1000)

    return download(url, retries - 1)
  }

  if (!response.ok) {
    throw new Error(`Could not load ${url.href} (${response.status})`)
  }

  return response
}

/**
 * Limit concurrent requests while retaining the order of the documentation index.
 * @template Page - URL or article descriptor.
 * @template T - Parsed data retained for each page.
 * @param pages - Distinct references from one provider.
 * @param read - Extract version metadata from a page.
 * @returns Parsed pages in index order.
 */
export async function readPages<Page, T>(
  pages: readonly Page[],
  read: (page: Page) => Promise<T>,
) {
  const results: T[] = []
  // Keep at most four requests in flight per documentation host.
  const batchSize = 4

  async function batchAt(i: number) {
    if (i >= pages.length) {
      return
    }

    const batch = pages.slice(i, i + batchSize)

    results.push(...(await Promise.all(batch.map(read))))
    await batchAt(i + batchSize)
  }

  await batchAt(0)

  return results
}

/**
 * Reject inconsistent minimum versions when two articles cover the same feature.
 * @param versions - Collected requirements for one section.
 * @param name - Unqualified method or template feature.
 * @param version - Documented minimum base library release.
 */
export function recordVersion(
  versions: Map<string, string>,
  name: string,
  version: string,
) {
  const previous = versions.get(name)

  if (previous !== undefined && previous !== version) {
    throw new Error(
      `Conflicting versions for ${name}: ${previous} and ${version}`,
    )
  }

  versions.set(name, version)
}

/**
 * Reject incomplete refreshes, including upstream format changes that hide existing entries.
 * @param platform - Workspace adapter to update.
 * @param apis - Direct methods and their minimum versions.
 * @param components - Native template features and their minimum versions.
 */
export function saveVersions(
  platform: 'qq' | 'baidu' | 'xhs',
  apis: Map<string, string>,
  components: Map<string, string>,
) {
  const file = new URL(
    `../packages-platforms/${platform}/src/data/${platform}.json`,
    import.meta.url,
  )
  const previous = v.parse(schema, JSON.parse(readFileSync(file, 'utf8')))

  function section(key: keyof typeof previous, versions: Map<string, string>) {
    const missing = Object.keys(previous[key]).filter(
      name => !versions.has(name),
    )

    if (!versions.size || missing.length) {
      throw new Error(
        `Incomplete ${platform} ${key} documentation. Missing: ${missing.join(', ')}`,
      )
    }

    return Object.fromEntries(
      [...versions].toSorted(([a], [b]) => a.localeCompare(b, 'en')),
    )
  }

  const data = {
    apis: section('apis', apis),
    components: section('components', components),
  }

  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
}
