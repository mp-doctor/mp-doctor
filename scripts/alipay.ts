import { execFileSync } from 'node:child_process'
import {
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/**
 * Read one snapshot of the official API and component documentation.
 * @param directory - Temporary workspace removed after extraction and validation.
 * @returns Root of the Mini Program documentation.
 */
async function download(directory: string) {
  const response = await fetch(
    'https://codeload.github.com/AlipayDocs/open-docs/tar.gz/refs/heads/main',
    {
      signal: AbortSignal.timeout(30000),
    },
  )

  if (!response.ok) {
    throw new Error(`Could not read Alipay documentation (${response.status})`)
  }

  execFileSync(
    'tar',
    [
      '-xzf',
      '-',
      '-C',
      directory,
      'open-docs-main/mini/api',
      'open-docs-main/mini/component',
    ],
    {
      input: Buffer.from(await response.arrayBuffer()),
    },
  )

  return join(directory, 'open-docs-main/mini')
}

/**
 * Match a single minimum library version in the introduction. Ignore client versions,
 * parameter tables, examples and requirements that differ across library branches.
 */
const requirement =
  /^(?:- )?(?:\u7248\u672c\u8981\u6c42)?\u57fa\u7840\u5e93\s*\[?(\d+\.\d+\.\d+)(?:\]\([^)]+\))?\s*(?:\u6216\u66f4\u9ad8\u7248\u672c|\u53ca\u4ee5\u4e0a|\u5f00\u59cb\u652f\u6301)[\s\u3002\uff0c\uff1b]/m

/**
 * Stop at tables, examples and API signatures to exclude per-parameter requirements.
 * @param file - Path to an official Markdown page.
 * @returns The declared minimum version, if present.
 */
function minimum(file: string) {
  const markdown = readFileSync(file, 'utf8')
  const introduction =
    markdown.split(
      /^(?:\||```|# (?:\u63a5\u53e3\u8c03\u7528|\u5c5e\u6027))/m,
      1,
    )[0] ?? ''

  return requirement.exec(introduction)?.[1]
}

/**
 * Include only direct my methods or built-in tags with a documented minimum.
 * @param root - Extracted documentation root.
 * @param kind - Section to index.
 * @returns Stable version map sorted by feature name.
 */
function versions(root: string, kind: 'api' | 'component') {
  const directory =
    kind === 'api' ? 'api' : 'component/\u57fa\u7840\u7ec4\u4ef6'
  const feature = kind === 'api' ? /^my\.(\w+)$/ : /^([a-z][a-z-]*)(?: |$)/
  const result = new Map<string, string>()

  for (const file of globSync(`${directory}/**/*.md`, { cwd: root })) {
    const name = feature.exec(basename(file, '.md'))?.[1]

    // Only calls are checked, so exclude the versioned my.env property.
    if (name !== undefined && name !== 'env') {
      const version = minimum(join(root, file))

      if (version !== undefined) {
        result.set(name, version)
      }
    }
  }

  if (!result.size) {
    throw new Error(
      `No Alipay ${kind} versions found. Check the documentation format.`,
    )
  }

  return Object.fromEntries(
    [...result].toSorted(([a], [b]) => a.localeCompare(b)),
  )
}

/**
 * Keep the previous offline tables intact if either section fails to load.
 */
const directory = mkdtempSync(join(tmpdir(), 'mp-doctor-alipay-'))

try {
  const root = await download(directory)
  const data = {
    apis: versions(root, 'api'),
    components: versions(root, 'component'),
  }

  writeFileSync(
    new URL(
      '../packages-platforms/alipay/src/data/alipay.json',
      import.meta.url,
    ),
    `${JSON.stringify(data, null, 2)}\n`,
  )
} finally {
  rmSync(directory, { recursive: true, force: true })
}
