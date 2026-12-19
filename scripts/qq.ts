import { DomUtils, parseDocument } from 'htmlparser2'
import { download, readPages, recordVersion, saveVersions } from './versions.ts'

/**
 * Official Mini Program documentation, separate from QQ Games.
 */
const root = new URL('https://q.qq.com/wiki/develop/miniprogram/')

/**
 * Two obsolete links remain in the API index. The update manager is covered by basic/update.html.
 */
const obsolete = new Set([
  'API/basic/qq.getUpdateManager.html',
  'API/media/radio.html',
])

/**
 * Discover published pages, collapsing anchors that share a single article.
 * @param section - API or native component index.
 * @returns Distinct HTML pages within the selected section.
 */
async function directory(section: 'API' | 'component') {
  const base = new URL(`${section}/`, root)
  const response = await download(base)
  const doc = parseDocument(await response.text())
  const pages = new Set<string>()

  for (const link of DomUtils.getElementsByTagName('a', doc)) {
    const url = new URL(link.attribs['href'] ?? '', base)

    // Capitalized class pages describe instance methods rather than direct host calls.
    if (
      url.href.startsWith(base.href) &&
      url.pathname.endsWith('.html') &&
      !/\/[A-Z]\w+\.html$/.test(url.pathname) &&
      !obsolete.has(url.pathname.slice(root.pathname.length))
    ) {
      pages.add(url.pathname)
    }
  }

  return [...pages].map(path => new URL(path, root))
}

/**
 * Match minimum library declarations without treating deprecation or OS-specific notes as introductions.
 * @param text - Feature introduction or button compatibility cell.
 * @returns Documented minimum library version.
 */
function minimum(text: string) {
  const note = text.replaceAll(/\s+/g, '')

  if (/Android|iOS/i.test(note)) {
    return undefined
  }

  return (
    /\u57fa\u7840\u5e93\u6700\u4f4e\u7248\u672c\u4e3a?(\d+\.\d+\.\d+)/.exec(
      note,
    )?.[1] ??
    /\u57fa\u7840\u5e93(?:\u4ece|\u7248\u672c)?(\d+\.\d+\.\d+)(?:\/\u624bQ[\d.]+)?(?:\u7248\u672c)?(?:\u5f00\u59cb\u652f\u6301|\u4ee5\u4e0a\u7248\u672c\u652f\u6301)/.exec(
      note,
    )?.[1]
  )
}

/**
 * Associate each method or tag with its own introduction, stopping at tables and subheadings.
 * @param html - Server-rendered page containing one or more feature sections.
 * @param kind - Direct API calls or native components.
 * @returns Requirements keyed by method, tag, or static button action.
 */
export function qqVersions(html: string, kind: 'api' | 'component') {
  const doc = parseDocument(html)
  const result = new Map<string, string>()
  const headings = DomUtils.findAll(
    element => /^h[1-4]$/.test(element.name),
    doc.children,
  )

  for (const heading of headings) {
    const label = DomUtils.textContent(heading).replace(/^#\s*/, '').trim()
    const name =
      kind === 'api'
        ? /^(?:\w+\s+)?qq\.(\w+)(?:\(|$)/.exec(label)?.[1]
        : /^([a-z][a-z-]*)$/.exec(label)?.[1]

    if (name === undefined) {
      continue
    }

    const parts: string[] = []

    for (
      let item = DomUtils.nextElementSibling(heading);
      item && ['p', 'blockquote', 'div'].includes(item.name);
      item = DomUtils.nextElementSibling(item)
    ) {
      parts.push(DomUtils.textContent(item))
    }

    const version = minimum(parts.join(' '))

    if (version !== undefined) {
      recordVersion(result, name, version)
    }
  }

  return result
}

/**
 * The third column of the open-type table carries the minimum for each button action.
 * @param html - Official button reference.
 * @returns Button features with explicit base library requirements.
 */
export function buttonVersions(html: string) {
  const result = new Map<string, string>()

  for (const row of DomUtils.getElementsByTagName('tr', parseDocument(html))) {
    const cells = DomUtils.getElementsByTagName('td', row).map(cell =>
      DomUtils.textContent(cell).trim(),
    )
    const [action, , note] = cells

    if (
      cells.length === 3 &&
      action !== undefined &&
      /^\w+$/.test(action) &&
      note !== undefined
    ) {
      const version = minimum(note)

      if (version !== undefined) {
        recordVersion(result, `button.open-type.${action}`, version)
      }
    }
  }

  return result
}

/**
 * Refresh both sections only after every published page has loaded.
 */
async function update() {
  const urls = [...(await directory('API')), ...(await directory('component'))]
  const apis = new Map<string, string>()
  const components = new Map<string, string>()

  await readPages(urls, async url => {
    const html = await (await download(url)).text()
    const api = url.pathname.startsWith(`${root.pathname}API/`)

    for (const [name, version] of qqVersions(html, api ? 'api' : 'component')) {
      recordVersion(api ? apis : components, name, version)
    }

    if (url.pathname.endsWith('/component/form/button.html')) {
      for (const [name, version] of buttonVersions(html)) {
        recordVersion(components, name, version)
      }
    }
  })
  saveVersions('qq', apis, components)
}

if (import.meta.main) {
  await update()
}
