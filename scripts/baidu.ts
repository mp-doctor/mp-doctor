import * as v from 'valibot'
import { download, readPages, recordVersion, saveVersions } from './versions.ts'

/**
 * Public documentation sections can nest sidebars at multiple levels.
 */
const node = v.object({
  link: v.optional(v.string()),
  text: v.optional(v.string()),
  nav: v.optional(v.array(v.unknown())),
  sidebar: v.optional(v.array(v.unknown())),
})

/**
 * Collect direct swan methods and native tags from the public navigation tree.
 * @param entries - Navigation or sidebar nodes.
 * @param paths - Unique documentation paths selected so far.
 */
function collect(entries: unknown[], paths: Set<string>) {
  for (const entry of entries) {
    const {
      link = '',
      text = '',
      nav = [],
      sidebar = [],
    } = v.parse(node, entry)

    if (
      (link.startsWith('/develop/api/') && /^swan\.\w+$/.test(text)) ||
      (link.startsWith('/develop/component/') &&
        /^[a-z][a-z-]*(?:\s|$)/.test(text))
    ) {
      paths.add(link)
    }

    collect(nav, paths)
    collect(sidebar, paths)
  }
}

/**
 * Read the same article paths as the official documentation site.
 * @returns Published API and component detail URLs.
 */
async function directory() {
  const response = await download(
    new URL('https://devforum.cdn.bcebos.com/mbdma/docs_file/nav.json'),
  )
  const paths = new Set<string>()

  collect(v.parse(v.array(v.unknown()), await response.json()), paths)

  return [...paths].map(path => {
    const url = new URL('https://smartprogram.baidu.com/forum/api/docs_detail')

    url.searchParams.set('path', path)
    url.searchParams.set('preview', '0')

    return url
  })
}

/**
 * Only the feature-level support note defines a minimum. Property tables and examples do not.
 */
const article = v.object({
  errno: v.literal(0),
  data: v.object({
    title: v.string(),
    nav: v.picklist(['api', 'component']),
    content: v.object({ support: v.nullish(v.string()) }),
  }),
})

/**
 * Extract explicit support introductions, skipping client requirements and changes to existing features.
 * @param note - Support paragraph from an official article.
 * @returns Minimum library version, if documented.
 */
export function baiduMinimum(note: string) {
  return /(?:^>\s*|\u3002)\u57fa\u7840\u5e93\s*v?(\d+\.\d+(?:\.\d+)?)\s*(?:\u7248\u672c)?(?:\u5f00\u59cb|\u8d77)\u652f\u6301[\u3002\uff0c,]/.exec(
    note,
  )?.[1]
}

/**
 * Update only direct calls and native tags. swan.env is a property.
 */
async function update() {
  const pages = await readPages(
    await directory(),
    async url => v.parse(article, await (await download(url)).json()).data,
  )
  const apis = new Map<string, string>()
  const components = new Map<string, string>()

  for (const { nav, title, content } of pages) {
    const name =
      nav === 'api'
        ? /^swan\.(\w+)$/.exec(title)?.[1]
        : /^([a-z][a-z-]*)(?:\s|$)/.exec(title)?.[1]
    const version = baiduMinimum(content.support ?? '')

    if (name !== undefined && title !== 'swan.env' && version !== undefined) {
      recordVersion(nav === 'api' ? apis : components, name, version)
    }
  }

  saveVersions('baidu', apis, components)
}

if (import.meta.main) {
  await update()
}
