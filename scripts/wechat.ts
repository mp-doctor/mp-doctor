import { readFileSync, writeFileSync } from 'node:fs'
import { format } from 'oxfmt'
import { saveCatalog } from './catalog.ts'

/**
 * API documentation in the official WeChat type declarations includes base library requirements for both hosts and plugins.
 */
const declarations = readFileSync(
  new URL(
    import.meta.resolve('miniprogram-api-typings/types/wx/lib.wx.api.d.ts'),
  ),
  'utf8',
)
/**
 * Only map documented result types with a known host factory.
 */
const factories = new Map([
  ['CameraContext', 'createCameraContext'],
  ['RequestTask', 'request'],
  ['FileSystemManager', 'getFileSystemManager'],
  ['MapContext', 'createMapContext'],
  ['DownloadTask', 'downloadFile'],
  ['UploadTask', 'uploadFile'],
  ['VideoContext', 'createVideoContext'],
  ['InnerAudioContext', 'createInnerAudioContext'],
  ['RecorderManager', 'getRecorderManager'],
])
/**
 * Minimum host versions, excluding plugin requirements and examples.
 */
const versions = new Map<string, string>()

/**
 * Include unversioned headings in the review inventory.
 */
const names = new Set<string>()

/**
 * Match the documented receiver before reading any examples or plugin notes.
 * @param block - One API documentation comment.
 * @returns Canonical key and source URL for known receivers.
 */
function methodHeading(block: string) {
  const heading =
    /^\/\*\* \[.*?(\w+)\.(\w+)\(.*?\]\((https:\/\/developers\.weixin\.qq\.com\/miniprogram\/dev\/api\/[^)]+)\)/

  const [title, owner, method, url] = heading.exec(block) ?? []
  const factory = factories.get(owner ?? '')

  if (
    title === undefined ||
    method === undefined ||
    (owner !== 'wx' && factory === undefined)
  ) {
    return undefined
  }

  const name = factory !== undefined ? `${factory}().${method}` : method
  const minimum =
    /^\s*\*\s*\* \u9700\u8981\u57fa\u7840\u5e93\uff1a\s*`([\d.]+)`/.exec(
      block.slice(title.length),
    )?.[1]

  if (minimum !== undefined) {
    versions.set(name, minimum)
  }

  return {
    name,
    url,
  }
}

/**
 * Extract only explicit deprecations from host and instance headings. Keep the
 * original API link separate from replacement links in the same JSDoc block.
 * @param source - Official host declarations.
 * @returns Migration metadata keyed by the unqualified method name.
 */
function readMethods(source: string) {
  const methods = new Map<
    string,
    { since: string; url: string; replacements: string[] }
  >()

  for (const [block] of source.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
    const entry = methodHeading(block)

    if (!entry) {
      continue
    }

    const { name, url } = entry

    names.add(name)
    const [annotation, since] =
      /@deprecated [^\n]*?\[([\d.]+)\].*/.exec(block) ?? []

    if (url !== undefined && annotation !== undefined && since !== undefined) {
      const replacements = Array.from(
        annotation.matchAll(/\[([\w.]+)\]\(https:\/\/[\w./-]+\/api\//g),
        match => match[1] ?? '',
      )

      methods.set(name, {
        since,
        url,
        replacements: [...new Set(replacements)],
      })
    }
  }

  return Object.fromEntries(methods)
}

/**
 * Deprecations are independent of minimum versions and include early APIs.
 */
const deprecated = readMethods(declarations)

if (
  !versions.has('getWindowInfo') ||
  !versions.has('request().onChunkReceived') ||
  deprecated['getSystemInfoSync']?.replacements.includes('wx.getWindowInfo') !==
    true
) {
  throw new Error('Could not find WeChat API deprecation annotations')
}

/**
 * Format replacement arrays consistently with the repository's JSON files.
 */
const formatted = await format(
  'deprecated.json',
  JSON.stringify(deprecated, null, 2),
  { printWidth: 80 },
)

if (formatted.errors.length) {
  throw new Error(formatted.errors.map(error => error.message).join('\n'))
}

writeFileSync(
  new URL('../packages-platforms/wechat/src/data/wechat.json', import.meta.url),
  `${JSON.stringify(Object.fromEntries(versions), null, 2)}\n`,
)

writeFileSync(
  new URL(
    '../packages-platforms/wechat/src/data/deprecated.json',
    import.meta.url,
  ),
  formatted.code,
)

saveCatalog('wechat', names)
