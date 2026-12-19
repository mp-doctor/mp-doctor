import { posix } from 'node:path'

/**
 * Validate segment boundaries without allocating arrays for every generated line.
 * @param mappings - Base64 VLQ mappings from a flat source map.
 * @returns Whether every segment encodes one, four or five complete fields.
 */
function validSegments(mappings: unknown): mappings is string {
  if (typeof mappings !== 'string') {
    return false
  }

  // The high bit of a Base64 digit marks continuation. A through f terminate a field.
  // A comma must be followed by another segment on the same line.
  const segment = /((?:[g-z0-9+/]*[A-Za-f]){1,5})(?:,(?=[a-zA-Z0-9+/])|;|$)/y
  let index = 0

  while (index < mappings.length) {
    if (mappings[index] === ';') {
      index++
      continue
    }

    segment.lastIndex = index
    const value = segment.exec(mappings)?.[1]

    const fields = value?.match(/[A-Za-f]/g)?.length

    if (fields !== 1 && fields !== 4 && fields !== 5) {
      return false
    }

    index = segment.lastIndex
  }

  return true
}

/**
 * Source entries and embedded file contents may use null for absent values.
 * @param value - Candidate source map array.
 * @returns Whether all entries are strings or null.
 */
function sourceList(value: unknown): value is (string | null)[] {
  return (
    Array.isArray(value) &&
    value.every(item => typeof item === 'string' || item === null)
  )
}

/**
 * Validate optional identifier names referenced by five-field segments.
 * @param value - Decoded names field.
 * @returns Whether every entry is a string.
 */
function nameList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

/**
 * Validate the fields used for tracing, omitting unknown JSON properties.
 * @param data - Decoded fields of a flat version 3 source map.
 * @returns Encoded map with default names, or undefined for malformed fields.
 */
export function encodedMap(data: Record<string, unknown>) {
  const {
    version,
    sources,
    mappings,
    names = [],
    sourceRoot,
    sourcesContent,
  } = data

  if (version !== 3 || !sourceList(sources) || !validSegments(mappings)) {
    return undefined
  }

  if (
    !nameList(names) ||
    (sourceRoot != null && typeof sourceRoot !== 'string')
  ) {
    return undefined
  }

  return {
    version: 3 as const,
    sources,
    mappings,
    names,
    ...(sourceRoot != null && { sourceRoot }),
    ...(sourceList(sourcesContent) && { sourcesContent }),
  }
}

/**
 * Resolve a trailing script or style directive without fetching remote URLs.
 * @param filename - Generated artifact.
 * @param code - Original text including comments.
 * @returns Local path, embedded data or an ignored explicit URL. No directive permits sibling lookup.
 */
export function directive(filename: string, code: string) {
  const match =
    /(?:\/\/[#@]|\/\*[#@])\s*sourceMappingURL\s*=\s*((?:data:[^\s]+?[^\s"'`])|[^\s*"'`]+)\s*(?:\*\/)?\s*$/i.exec(
      code,
    )

  if (!match) {
    return undefined
  }

  const url = match[1] ?? ''

  const offset = match.index + match[0].lastIndexOf(url)

  if (/^data:/i.test(url)) {
    return {
      inline: url,
      offset,
    }
  }

  const raw = url.replace(/[?#].*$/, '')

  if (!raw || /^(?:[\w+.-]+:|\/\/)/.test(raw)) {
    return {
      offset,
    }
  }

  try {
    const path = decodeURIComponent(raw).replaceAll('\\', '/')
    const base = path.startsWith('/') ? '/' : posix.dirname(filename)

    return {
      path: posix.join(base, path).replace(/^\//, ''),
      offset,
    }
  } catch {
    return {
      offset,
    }
  }
}

/**
 * Resolve the input used for mapping and parse-error deduplication.
 * @param filename - Generated artifact path.
 * @param code - Generated text.
 * @returns Explicit directive or the conventional adjacent map path.
 */
export function mapLink(filename: string, code: string) {
  return (
    directive(filename, code) ?? { path: `${filename}.map`, inline: undefined }
  )
}
