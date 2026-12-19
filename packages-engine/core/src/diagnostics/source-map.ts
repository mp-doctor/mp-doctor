import { Buffer } from 'node:buffer'
import { posix } from 'node:path'
import { TraceMap } from '@jridgewell/trace-mapping'
import { mapLink, encodedMap } from '../../../../internal/source-map'
import { timed } from '../scan/profile'
import type { createScanProject } from '../scan/project'

/**
 * Decode embedded JSON without accepting unrelated data URL payloads.
 * @param url - Complete data URL from a trailing directive.
 * @returns UTF-8 map text. Malformed encodings are handled by the map reader.
 */
function inlineText(url: string) {
  const comma = url.indexOf(',')
  const header = url.slice(0, comma)

  if (comma < 0 || !/^data:application\/json(?:;[^,]*)?$/i.test(header)) {
    throw new Error('Invalid inline source map')
  }

  const payload = url.slice(comma + 1)
  const data = payload.includes('%') ? decodeURIComponent(payload) : payload

  return /;base64$/i.test(header)
    ? Buffer.from(data, 'base64').toString('utf8')
    : data
}

/**
 * Resolve the next stage lazily without retaining projects beyond their maps.
 */
const stages = new WeakMap<TraceMap, (source: string) => TraceMap | undefined>()

/**
 * Look up a local intermediate map in the original artifact's path space.
 * @param map - Current stage of the source map chain.
 * @param source - Intermediate file relative to the original artifact.
 * @returns The next stage when the build contains its map.
 */
export function nextMap(map: TraceMap, source: string) {
  return stages.get(map)?.(source)
}

/**
 * Register a lazy resolver for generated scripts and styles in the build index.
 * @param project - Indexed build files and incremental dependencies.
 * @param file - Initial artifact used as the reporting base.
 * @param link - Initial map location.
 * @param invalid - Error listener for the initial stage.
 * @returns First map with a shared per-artifact resolver.
 */
export function loadMap(
  project: ReturnType<typeof createScanProject>,
  file: string,
  link: ReturnType<typeof mapLink>,
  invalid?: (label: string) => void,
) {
  const first = readMap(project, { file, artifact: file }, link, invalid)

  if (!first) {
    return undefined
  }

  const cache = new Map<
    string,
    { map: TraceMap | undefined; path: string | undefined }
  >([[file, { map: first, path: link.path }]])
  const base = posix.dirname(file)

  function resolve(source: string): TraceMap | undefined {
    if (
      !/\.(?:[cm]?js|css|wxss|ttss|acss|qss|swan|wxs|sjs)$/i.test(source) ||
      /^(?:[\w+.-]+:|[/\\])/.test(source)
    ) {
      return undefined
    }

    const path = posix.join(base, source)

    if (path.startsWith('../')) {
      return undefined
    }

    project.cache?.dependOn(path)
    const cached = cache.get(path)

    if (cached) {
      // A cross-file lookup may reuse a map in a different cache transaction.
      if (cached.path !== undefined) {
        project.cache?.dependOn(cached.path)
      }

      return cached.map
    }

    const code = project.context.files.has(path) ? project.consume(path) : ''
    const child = mapLink(path, code)
    const next = readMap(project, { file, artifact: path }, child)

    if (next) {
      stages.set(next, resolve)
    }

    cache.set(path, { map: next, path: child.path })

    return next
  }

  stages.set(first, resolve)

  return first
}

/**
 * Read only indexed artifacts. An explicit directive takes precedence over a sibling map.
 * @param project - Scan readers and incremental dependency tracker.
 * @param paths - Reporting base and intermediate artifact owning the map.
 * @param link - Resolved directive or adjacent file candidate.
 * @param invalid - Parse error listener receiving a short label without embedded data.
 * @returns Map with source paths relative to the generated file's directory.
 */
function readMap(
  project: ReturnType<typeof createScanProject>,
  { file, artifact }: { file: string; artifact: string },
  link: ReturnType<typeof mapLink>,
  invalid?: (label: string) => void,
) {
  const { path, inline } = link

  if (path === undefined) {
    if (inline === undefined) {
      return undefined
    }

    try {
      return timed(project.profile, 'parse', () =>
        parseMap(
          inlineText(inline),
          project.includeSourceContext,
          artifact === file
            ? undefined
            : posix.relative(posix.dirname(file), artifact),
        ),
      )
    } catch {
      invalid?.(`embedded in ${file}`)

      return undefined
    }
  }

  project.cache?.dependOn(path)

  if (!project.context.files.has(path)) {
    return undefined
  }

  // Keep filesystem failures separate from malformed map contents.
  const text = project.consume(path)

  try {
    return timed(project.profile, 'parse', () =>
      parseMap(
        text,
        project.includeSourceContext,
        posix.relative(posix.dirname(file), path),
      ),
    )
  } catch {
    invalid?.(path)

    return undefined
  }
}

/**
 * Validate encoded mappings before the trace library decodes them lazily.
 * @param text - JSON from a local or embedded map.
 * @param context - Retain embedded sources only for requested excerpts.
 * @param base - External map path relative to the artifact directory.
 * @returns Parsed map, or undefined for structural errors handled by mp/invalid-source-map.
 */
function parseMap(text: string, context: boolean, base?: string) {
  const fields: unknown = JSON.parse(text)

  if (
    fields === null ||
    typeof fields !== 'object' ||
    !('sources' in fields) ||
    !('mappings' in fields)
  ) {
    throw new Error('Missing source map fields')
  }

  // Avoid retaining embedded source text while the trace library indexes mappings.
  const map = encodedMap(
    context ? { ...fields } : { ...fields, sourcesContent: null },
  )

  if (!map) {
    if (base === undefined) {
      throw new Error('Invalid embedded source map')
    }

    return undefined
  }

  return new TraceMap(map, base)
}
