import { setTimeout as delay } from 'node:timers/promises'
import { DomUtils, parseDocument } from 'htmlparser2'
import { download, readPages, recordVersion, saveVersions } from './versions.ts'

/**
 * Official Mini Program references with explicit minimum base library versions.
 * Keep the Mini Program and widget articles separate even when their titles match.
 */
const articles = [
  ['DC437650', 'apis', ['followOfficialAccount']],
  ['DC906776', 'apis', ['createInnerAudioContext']],
  ['DC940547', 'apis', ['getRecorderManager']],
  ['DC706465', 'apis', ['createReservation']],
  [
    'DC975743',
    'apis',
    ['reserveLivestream', 'openLivestream', 'replayLivestream'],
  ],
  ['DC820751', 'apis', ['request().onHeadersReceived']],
  ['DC879038', 'apis', ['request().offHeadersReceived']],
  ['DC473265', 'apis', ['request().onChunkReceived']],
  ['DC259168', 'apis', ['request().offChunkReceived']],
  ['DC659866', 'apis', ['request().abort']],
  ['DC698083', 'apis', ['getFileSystemManager().access']],
  ['DC062288', 'apis', ['getFileSystemManager().accessSync']],
  ['DC136529', 'apis', ['getFileSystemManager().appendFile']],
  ['DC938448', 'apis', ['getFileSystemManager().appendFileSync']],
  ['DC855018', 'apis', ['getFileSystemManager().copyFile']],
  ['DC609890', 'apis', ['getFileSystemManager().copyFileSync']],
  ['DC296710', 'apis', ['getFileSystemManager().getFileInfo']],
  ['DC836896', 'apis', ['getFileSystemManager().mkdirSync']],
  ['DC327474', 'apis', ['getFileSystemManager().readdir']],
  ['DC632560', 'apis', ['getFileSystemManager().rmdir']],
  ['DC326946', 'apis', ['getFileSystemManager().rename']],
  ['DC738546', 'apis', ['getFileSystemManager().renameSync']],
  ['DC562426', 'apis', ['getFileSystemManager().readFile']],
  ['DC966714', 'apis', ['getFileSystemManager().readFileSync']],
  ['DC698448', 'apis', ['getFileSystemManager().removeSavedFile']],
  ['DC199632', 'apis', ['getFileSystemManager().stat']],
  ['DC864322', 'apis', ['getFileSystemManager().statSync']],
  ['DC481293', 'apis', ['getFileSystemManager().saveFile']],
  ['DC783476', 'apis', ['getFileSystemManager().saveFileSync']],
  ['DC446581', 'apis', ['getFileSystemManager().truncate']],
  ['DC035977', 'apis', ['getFileSystemManager().truncateSync']],
  ['DC678561', 'apis', ['getFileSystemManager().unlink']],
  ['DC639532', 'apis', ['getFileSystemManager().unlinkSync']],
  ['DC383912', 'apis', ['getFileSystemManager().unzip']],
  ['DC242059', 'apis', ['getFileSystemManager().writeFileSync']],
  ['DC045922', 'components', ['canvas']],
  ['DC743133', 'components', ['post-note-button']],
  ['DC532545', 'components', ['group-chat-card']],
  ['DC803600', 'components', ['template']],
  ['DC528327', 'components', ['import', 'include']],
] as const

/**
 * Introductions listed only in the official release notes (DC600298).
 * Review these entries manually when the platform publishes new releases.
 */
const releases = {
  apis: {
    alipayAuth: '3.104.0',
    getXhsConfig: '3.128.0',
    setScreenBrightness: '3.134.1',
    chooseSystemFile: '3.138.0',
    chooseWeChatFile: '3.139.0',
  },
  components: { camera: '3.109.0', 'video-player': '3.115.3' },
}

/**
 * Locate the introductory paragraph before any property tables or examples.
 * @param body - Article markup following the update timestamp.
 * @param feature - Method name when multiple references share one article.
 * @returns Paragraph for the requested section, if present.
 */
function introduction(body: string, feature?: string) {
  const document = parseDocument(body.split(/\u8be5\u6587\u6863/, 1)[0] ?? '')

  // A shared article can give each API a different minimum.
  if (feature?.endsWith('Livestream') === true) {
    const sections = DomUtils.findAll(
      element => /^h[1-6]$/.test(element.name) || element.name === 'p',
      document.children,
    )
    const index = sections.findIndex(
      element =>
        element.name !== 'p' &&
        DomUtils.textContent(element).trim() === `xhs.${feature}`,
    )
    const next = sections[index + 1]

    return index >= 0 && next?.name === 'p' ? next : undefined
  }

  return DomUtils.getElementsByTagName('p', document)[0]
}

/**
 * Read only the first paragraph of the published article. Later tables describe individual properties.
 * @param html - Server-rendered documentation with an update timestamp.
 * @param feature - Select a method heading on shared pages or the canvas-specific note.
 * @returns Exact base library minimum, excluding IDE, client and wildcard versions.
 */
export function xhsMinimum(html: string, feature?: string) {
  const body = html.split(/\u66f4\u65b0\u65f6\u95f4\uff1a/, 2)[1]

  if (body === undefined) {
    return undefined
  }

  const paragraph = introduction(body, feature)

  if (!paragraph) {
    return undefined
  }

  const note = DomUtils.textContent(paragraph).trim()

  // The canvas introduction omits the library label. Its usage note confirms the inclusive boundary.
  if (feature === 'canvas') {
    return /^canvas\u7ec4\u4ef6\s*\uff08(\d+\.\d+\.\d+)\u4e4b\u540e\u5f00\u59cb\u652f\u6301\uff09$/.exec(
      note,
    )?.[1]
  }

  const match =
    /\u57fa\u7840\u5e93(?:\u7248\u672c)?\s*(?:>=\s*(\d+\.\d+\.\d+)(?![\d.])|(\d+\.\d+\.\d+)\s*(?:\u7248\u672c)?\u5f00\u59cb\u652f\u6301)/.exec(
      note,
    )

  return match?.[1] ?? match?.[2]
}

/**
 * Some successful responses contain an empty article shell. Retry those before failing the refresh.
 * @param url - Official feature article.
 * @param names - Features whose introductions must be present.
 * @param attempt - Zero-based attempt for the current article.
 * @returns Verified minimum versions in feature order.
 */
async function readMinimum(
  url: URL,
  names: readonly string[],
  attempt = 0,
): Promise<Map<string, string>> {
  const response = await download(url)
  const html = await response.text()
  const versions = new Map<string, string>()

  for (const name of names) {
    const version = xhsMinimum(html, name)

    if (version !== undefined) {
      recordVersion(versions, name, version)
    }
  }

  if (versions.size === names.length) {
    return versions
  }

  // Retry only empty shells. A populated page without a minimum needs manual review.
  const empty = /\u66f4\u65b0\u65f6\u95f4\uff1a\s*</.test(html)

  if (!empty || attempt === 4) {
    throw new Error(`Missing Xiaohongshu minimum version at ${url.href}`)
  }

  // Back off for 1, 2, 4 and 8 seconds while the documentation server refreshes its cache.
  await delay(1000 * 2 ** attempt)

  return readMinimum(url, names, attempt + 1)
}

/**
 * Merge the published article requirements with manually reviewed release notes.
 */
async function update() {
  const tables = {
    apis: new Map(Object.entries(releases.apis)),
    components: new Map(Object.entries(releases.components)),
  }
  const results = await readPages(articles, async ([id, section, names]) => {
    const url = new URL(`https://miniapp.xiaohongshu.com/doc/${id}`)
    const versions = await readMinimum(url, names)

    return {
      section,
      versions,
    }
  })

  for (const { section, versions } of results) {
    for (const [name, version] of versions) {
      recordVersion(tables[section], name, version)
    }
  }

  saveVersions('xhs', tables.apis, tables.components)
}

if (import.meta.main) {
  await update()
}
