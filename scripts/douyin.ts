import { writeFileSync } from 'node:fs'
import { DomUtils, parseDocument } from 'htmlparser2'
import { saveCatalog } from './catalog.ts'

/**
 * Restrict documentation links to the official Mini Program API and component directories.
 */
const base = new URL(
  'https://developer.open-douyin.com/docs/resource/zh-CN/mini-app/develop/',
)

/**
 * Read the server-rendered documentation without running page scripts.
 * @param url - Official overview or feature page.
 * @returns Parsed HTML for link and version extraction.
 */
async function article(url: URL) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) })

  if (!response.ok) {
    throw new Error(`Could not read ${url.href} (${response.status})`)
  }

  return parseDocument(await response.text())
}

/**
 * Resolve instance headings only for known host factories.
 * @param label - API directory link text.
 * @returns Canonical direct or instance key.
 */
function apiName(label: string) {
  return /^(?:tt|CameraContext|VideoContext|RequestTask)\.\w+$/.test(label)
    ? label
        .replace(/^tt\./, '')
        .replace(/^RequestTask\./, 'request().')
        .replace(/^(CameraContext|VideoContext)\./, 'create$1().')
    : undefined
}

/**
 * Read only the first attribute table, excluding nested option objects.
 * @param tag - Built-in component name.
 * @param doc - Official component page.
 * @returns Versioned attribute and event keys.
 */
function attributes(tag: string, doc: ReturnType<typeof parseDocument>) {
  const result = new Map<string, string>()

  if (!['camera', 'scroll-view', 'video'].includes(tag)) {
    return result
  }

  const table = DomUtils.getElementsByTagName('table', doc).find(item =>
    DomUtils.textContent(item).trim().startsWith('\u5c5e\u6027\u540d'),
  )

  if (!table) {
    throw new Error(`Missing attribute table for ${tag}`)
  }

  for (const row of DomUtils.getElementsByTagName('tr', table)) {
    const cells = DomUtils.getElementsByTagName('td', row).map(cell =>
      DomUtils.textContent(cell).trim(),
    )
    const name = cells[0]
    const version = cells.at(-1)

    if (
      name !== undefined &&
      /^[a-z][a-z-]*$/.test(name) &&
      version !== undefined &&
      /^\d+\.\d+\.\d+$/.test(version) &&
      version !== '1.0.0'
    ) {
      result.set(`${tag}.${name.replace(/^bind/, 'bind:')}`, version)
    }
  }

  return result
}

/**
 * Follow tt methods, selected instance methods and matching component slugs. Some button links describe individual capabilities.
 * @param kind - Official documentation section.
 * @returns Unique feature names and their source pages.
 */
async function directory(kind: 'api' | 'component') {
  const root = new URL(`${kind}/`, base)
  const doc = await article(new URL('overview', root))
  const pages = new Map<string, URL>()

  for (const link of DomUtils.getElementsByTagName('a', doc)) {
    const url = new URL(link.attribs['href'] ?? '', base)
    const label = DomUtils.textContent(link).trim()
    const name =
      kind === 'api' ? apiName(label) : /^([a-z-]+)\b/.exec(label)?.[1]

    if (name === undefined || !url.href.startsWith(root.href)) {
      continue
    }

    if (
      kind === 'api' ||
      url.pathname.replace(/\/$/, '').endsWith(`/${name}`)
    ) {
      pages.set(name, url)
    }
  }

  return [...pages].toSorted(([a], [b]) => a.localeCompare(b))
}

/**
 * Keep API directory coverage separate from the version filter.
 */
const names = new Set<string>()

/**
 * Extract only explicit minimum versions in the introductory blockquote.
 * @param kind - Section to update.
 * @returns Version map without features available since the first release.
 */
async function versions(kind: 'api' | 'component') {
  const pages = await directory(kind)
  const result = new Map<string, string>()
  // The first note identifies the method or component. Later notes may describe a parameter or client version.
  const requirement =
    kind === 'api'
      ? /\u57fa\u7840\u5e93\s*(\d+\.\d+\.\d+)\s*\u5f00\u59cb\u652f\u6301(?:\u672c\u65b9\u6cd5|\u3002)/
      : /\u57fa\u7840\u5e93\s*(\d+\.\d+\.\d+)\s*\u5f00\u59cb\u652f\u6301\u672c\u7ec4\u4ef6/
  const batchSize = 4

  async function readBatch(i: number) {
    if (i >= pages.length) {
      return
    }

    const batch = pages.slice(i, i + batchSize)
    const entries = await Promise.all(
      batch.map(async ([name, url]) => {
        const doc = await article(url)
        const quote = DomUtils.getElementsByTagName('blockquote', doc)[0]
        const version =
          quote && requirement.exec(DomUtils.textContent(quote))?.[1]

        return {
          name,
          version,
          fields: kind === 'component' ? attributes(name, doc) : [],
        }
      }),
    )

    for (const { name, version, fields } of entries) {
      if (kind === 'api') {
        names.add(name)
      }

      for (const [key, value] of fields) {
        result.set(key, value)
      }

      if (version !== undefined && version !== '1.0.0') {
        result.set(name, version)
      }
    }

    await readBatch(i + batchSize)
  }

  await readBatch(0)

  if (!result.size) {
    throw new Error(
      `No Douyin ${kind} versions found. Check the upstream documentation format.`,
    )
  }

  return Object.fromEntries(
    [...result].toSorted(([a], [b]) => a.localeCompare(b)),
  )
}

/**
 * Fetch both sections before replacing the offline tables.
 */
const data = {
  apis: await versions('api'),
  components: await versions('component'),
}

writeFileSync(
  new URL('../packages-platforms/douyin/src/data/douyin.json', import.meta.url),
  `${JSON.stringify(data, null, 2)}\n`,
)

saveCatalog('douyin', names)
