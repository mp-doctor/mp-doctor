import type { DependencyHandler } from '@mp-doctor/types'
import * as v from 'valibot'
import { literalRecord } from '../../internal/validation'
import { jsonLocator, syntaxOffset, validationError } from './json'

/**
 * Require named component paths in application, page and component manifests.
 */
export const usingComponents = v.optional(literalRecord(v.string()))

/**
 * Save manifest parse errors for file checks to report in scan order. Project configuration has separate validation rules.
 * @param file - Relative manifest path.
 * @param code - Original file contents.
 * @param appSchema - Platform-specific application configuration.
 * @param schema - Fields shared by individual pages and components.
 * @returns Manifest fields, raw project configuration, or an error description.
 */
function parseManifest<T>(
  file: string,
  code: string,
  appSchema: v.GenericSchema<unknown, T>,
  schema: v.GenericSchema<unknown, T>,
) {
  let raw: unknown

  try {
    raw = JSON.parse(code)
  } catch (cause) {
    return {
      error: { feature: String(cause), offset: syntaxOffset(code) },
    }
  }

  const result = v.safeParse(file === 'app.json' ? appSchema : schema, raw)

  if (!result.success && file === 'app.json') {
    return {
      error: validationError(result.issues, jsonLocator(code)),
    }
  }

  return {
    config: result.success ? result.output : undefined,
    raw: file === 'project.config.json' ? raw : undefined,
  }
}

/**
 * Share parsed manifests across the subpackage index, manifest checks, and matching templates and styles during this scan.
 * @param read - Read indexed manifests, including excluded files still referenced by templates.
 * @param appSchema - Validation for app.json.
 * @param schema - Validation for page and component manifests.
 * @returns A function that looks up parse results by manifest path.
 */
export function createManifestLoader<T>(
  read: (file: string) => string,
  appSchema: v.GenericSchema<unknown, T>,
  schema: v.GenericSchema<unknown, T>,
) {
  const cache = new Map<string, ReturnType<typeof parseManifest<T>>>()

  return (file: string, code?: string) => {
    const cached = cache.get(file)

    if (cached) {
      return cached
    }

    const result = parseManifest(file, code ?? read(file), appSchema, schema)

    cache.set(file, result)

    return result
  }
}

/**
 * Check static component implementations at their JSON string tokens.
 * @param components - Global or local component declarations.
 * @param locate - Map component keys to source offsets.
 * @param link - Resolve local paths and collect dependencies.
 */
export function linkComponents(
  components: Record<string, string> | undefined,
  locate: ReturnType<typeof jsonLocator>,
  link: DependencyHandler,
) {
  for (const [name, path] of Object.entries(components ?? {})) {
    if (path.includes('://') || path === 'view') {
      continue
    }

    link(`${path}.js`, locate(['usingComponents', name]), 'component')
  }
}
