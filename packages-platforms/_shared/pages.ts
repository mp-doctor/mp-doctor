import { posix } from 'node:path'
import type { RuleId } from '@mp-doctor/types'
import type { JSONPath } from 'jsonc-parser'
import * as v from 'valibot'
import type { PageContext } from './tabs'

/**
 * A subpackage may be referenced by its root or its optional name.
 */
const subPackages = v.array(
  v.object({
    root: v.string(),
    name: v.optional(v.string()),
    pages: v.array(v.string()),
    independent: v.optional(v.boolean()),
  }),
)

/**
 * Main and subpackage page fields shared by the platform manifests.
 */
export const pageFields = {
  pages: v.optional(v.array(v.string())),
  subPackages: v.optional(subPackages),
  subpackages: v.optional(subPackages),
}

/**
 * Page fields read from the selected platform's validated app.json.
 */
export type PageManifest = v.InferOutput<
  v.ObjectSchema<typeof pageFields, undefined>
>

/**
 * Keep each registration's array index even when several declarations resolve to the same page.
 * @param app - Validated app configuration.
 * @returns Page paths and their corresponding JSON paths in declaration order.
 */
export function registrations(app: PageManifest) {
  const entries: { page: string; path: JSONPath }[] = []
  const key = app.subPackages ? 'subPackages' : 'subpackages'

  for (const [index, page] of (app.pages ?? []).entries()) {
    entries.push({ page: posix.normalize(page), path: ['pages', index] })
  }

  for (const [index, item] of (app[key] ?? []).entries()) {
    for (const [i, page] of item.pages.entries()) {
      entries.push({
        page: posix.join(item.root, page),
        path: [key, index, 'pages', i],
      })
    }
  }

  return entries
}

/**
 * Collect resolved page files for each occurrence and report missing files once per page.
 * @param registration - Page declaration and duplicate state.
 * @param context - Location and reporting hooks for the manifest.
 * @param template - Required template extension, including the dot.
 * @param missing - Platform event for missing page files.
 */
function checkPageFiles(
  {
    page,
    path,
    duplicate,
  }: { page: string; path: JSONPath; duplicate: boolean },
  { files, locate, emit, recordReference }: PageContext,
  template: string,
  missing: RuleId,
) {
  for (const ext of ['.js', template]) {
    const to = page + ext

    if (files.has(to)) {
      recordReference?.({
        from: 'app.json',
        to,
        kind: ext === '.js' ? 'route' : 'template',
        offset: locate(path),
      })
    } else if (!duplicate) {
      emit(missing, locate(path), { feature: to })
    }
  }
}

/**
 * Check normalized registrations once per destination while preserving every
 * reference occurrence and the location of each repeated declaration.
 * @param entries - Main and subpackage registrations in declaration order.
 * @param context - Manifest locations, files and diagnostic handlers.
 * @param template - Required template extension.
 * @param namespace - Selected platform's event prefix.
 */
export function checkRegistrations(
  entries: ReturnType<typeof registrations>,
  context: PageContext,
  template: string,
  namespace: string,
) {
  const seen = new Set<string>()

  for (const entry of entries) {
    const duplicate = seen.has(entry.page)

    if (duplicate) {
      context.emit(`${namespace}/duplicate-page`, context.locate(entry.path), {
        feature: entry.page,
      })
    }

    checkPageFiles(
      { ...entry, duplicate },
      context,
      template,
      `${namespace}/missing-reference`,
    )
    seen.add(entry.page)
  }
}
