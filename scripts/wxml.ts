import { writeFileSync } from 'node:fs'
import { DomUtils, parseDocument } from 'htmlparser2'

/**
 * Base path shared by the WeChat component index and individual component pages.
 */
const base = 'https://developers.weixin.qq.com/miniprogram/dev/component/'

/**
 * Fetch the main documentation content, excluding navigation and recommended links.
 * @param name - Component name or index for the directory page.
 * @returns Main content node.
 */
async function article(name: string) {
  const response = await fetch(`${base}${name}.html`, {
    signal: AbortSignal.timeout(30000),
  })
  const root = DomUtils.getElementById(
    'doc-content',
    parseDocument(await response.text()),
  )

  if (!response.ok || !root) {
    throw new Error(
      `Could not read documentation for component ${name} (${response.status})`,
    )
  }

  return root
}

/**
 * Record only features with explicit version requirements and skip attributes available since the first release.
 * @param name - Component name.
 * @returns Version and renderer requirements by component, attribute, and static enum value.
 */
async function component(name: string) {
  const root = await article(name)
  const intro = DomUtils.textContent(root).trim()
  // Match the exact base library and renderer labels in the upstream WeChat documentation.
  const version =
    /\u57fa\u7840\u5e93\s*([\d.]+)\s*\u5f00\u59cb\u652f\u6301/.exec(intro)?.[1]
  const renderer =
    /\u6e32\u67d3\u6846\u67b6\u652f\u6301\u60c5\u51b5\uff1a([^\n]+)/.exec(
      intro,
    )?.[1] ?? ''
  const versions = new Map<string, string>()

  function record(key: string, value?: string) {
    if (
      value !== undefined &&
      /^\d+\.\d+\.\d+$/.test(value) &&
      value !== '1.0.0'
    ) {
      versions.set(key, value)
    }
  }

  record(name, version)

  for (const row of DomUtils.getElementsByTagName('tr', root)) {
    // Read the last six columns because the attribute table may include an extra column for expand buttons.
    const cells = DomUtils.getElementsByTagName('td', row.children, false)
    const attr = DomUtils.textContent(cells.slice(-6, -5)).trim()

    if (!/^[\w:-]+$/.test(attr)) {
      continue
    }

    const key = `${name}.${attr.replace(/^bind:?/, 'bind:')}`

    record(key, DomUtils.textContent(cells.slice(-1)).trim())
    const next = DomUtils.nextElementSibling(row)

    if (next?.attribs['class'] === 'children-table') {
      valuesFor(key, next, record)
    }
  }

  return {
    name,
    versions,
    renderer,
  }
}

/**
 * Read per-value versions from the table of allowed values immediately following the attribute.
 * @param key - Component and attribute names.
 * @param table - Row containing the nested table.
 * @param record - Callback that records each version.
 */
function valuesFor(
  key: string,
  table: Awaited<ReturnType<typeof article>>,
  record: (key: string, value?: string) => void,
) {
  for (const row of DomUtils.getElementsByTagName('tr', table)) {
    const cells = DomUtils.getElementsByTagName('td', row.children, false)
    const value = DomUtils.textContent(cells.slice(0, 1)).trim()

    if (cells.length === 3 && /^[\w-]+$/.test(value)) {
      record(`${key}=${value}`, DomUtils.textContent(cells.slice(-1)).trim())
    }
  }
}

/**
 * Collect component links from the index and skip overview pages.
 * @returns Sorted tag names.
 */
async function componentNames() {
  const index = await article('index')
  const names = new Set<string>()

  for (const link of DomUtils.getElementsByTagName('a', index)) {
    const name = /^\.\/([a-z-]+)$/.exec(link.attribs['href'] ?? '')?.[1]

    if (
      name !== undefined &&
      !['aria-component', 'native-component'].includes(name)
    ) {
      names.add(name)
    }
  }

  return [...names].toSorted()
}

/**
 * Fetch four pages concurrently and wait for the entire batch before starting the next one.
 * @param names - Remaining component names.
 * @returns Version data in index order.
 */
async function readBatch(
  names: string[],
): Promise<Awaited<ReturnType<typeof component>>[]> {
  if (!names.length) {
    return []
  }

  const results = await Promise.all(names.slice(0, 4).map(component))

  return [...results, ...(await readBatch(names.slice(4)))]
}

/**
 * Record only components with an explicit renderer restriction.
 * @param description - Renderer support information from the documentation.
 * @returns The only supported renderer.
 */
function exclusiveRenderer(description: string) {
  if (description.startsWith('Skyline') && !description.includes('WebView')) {
    return 'skyline'
  }

  return description.trim() === 'WebView' ? 'webview' : undefined
}

/**
 * Combine version tables and verify key entries to catch data loss when the documentation format changes.
 */
async function update() {
  const results = await readBatch(await componentNames())
  const versions = new Map(results.flatMap(result => [...result.versions]))
  const renderers = new Map<string, string>()

  for (const result of results) {
    const renderer = exclusiveRenderer(result.renderer)

    if (renderer !== undefined) {
      renderers.set(result.name, renderer)
    }
  }

  if (
    !versions.has('scroll-view.bind:refresherrefresh') ||
    !versions.has('button.open-type=chooseAvatar') ||
    renderers.get('list-view') !== 'skyline'
  ) {
    throw new Error(
      'The component documentation format has changed. Check version and renderer data.',
    )
  }

  const data = {
    versions: Object.fromEntries(versions),
    renderers: Object.fromEntries(renderers),
  }

  writeFileSync(
    new URL('../packages-platforms/wechat/src/data/wxml.json', import.meta.url),
    `${JSON.stringify(data, null, 2)}\n`,
  )
}

await update()
