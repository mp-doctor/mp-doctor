import { traceSegment, type TraceMap } from '@jridgewell/trace-mapping'
import type { Location } from '@mp-doctor/types'
import { nextMap } from './source-map'

/**
 * Source maps use zero-based columns.
 * @param map - Source map for the file.
 * @param loc - One-based position in the generated file.
 * @param context - Include nearby embedded source lines for the primary finding.
 * @returns Original source location and optional excerpt.
 */
function original(map: TraceMap | undefined, loc: Location, context: boolean) {
  if (!map) {
    return undefined
  }

  const segment = traceSegment(map, loc.line - 1, loc.column - 1)

  if (!segment || segment.length === 1) {
    return undefined
  }

  const [, index, line, column] = segment
  const file = map.resolvedSources[index]

  if (
    file === undefined ||
    (map.sources[index] ?? '') === '' ||
    Math.min(line, column) < 0
  ) {
    return undefined
  }

  const source = { file, line: line + 1, column: column + 1 }
  const sourceSnippet = context ? excerpt(map, index, line, column) : undefined

  return {
    source,
    ...(sourceSnippet !== undefined && { sourceSnippet }),
  }
}

/**
 * Cache line boundaries only for referenced sources while their map remains live.
 */
const lineStarts = new WeakMap<
  TraceMap,
  Map<number, ReturnType<typeof sourceIndex>>
>()

/**
 * Show one surrounding line on either side, clipping long lines around the match.
 * @param map - Parsed map with optional embedded source text.
 * @param index - Source index in the map.
 * @param line - Zero-based original line.
 * @param column - Zero-based UTF-16 column.
 * @returns Numbered lines or undefined if the mapped line is missing.
 */
function excerpt(map: TraceMap, index: number, line: number, column: number) {
  const text = map.sourcesContent?.[index]

  if (typeof text !== 'string') {
    return undefined
  }

  const cache =
    lineStarts.get(map) ?? new Map<number, ReturnType<typeof sourceIndex>>()
  let lookup = cache.get(index)

  if (!lookup) {
    lookup = sourceIndex(text)
    cache.set(index, lookup)
    lineStarts.set(map, cache)
  }

  const starts = lookup(line)

  if (line >= starts.length) {
    return undefined
  }

  return sourceLines(text, starts, line, column)
}

/**
 * Limit each displayed source line to 160 code units.
 * @param text - Original source.
 * @param starts - Line offsets.
 * @param line - Zero-based line to mark.
 * @param column - Zero-based column to keep visible.
 * @returns Escaped-at-render-time text with a marker on the mapped line.
 */
function sourceLines(
  text: string,
  starts: number[],
  line: number,
  column: number,
) {
  const lines: string[] = []
  const width = 160

  for (
    let i = Math.max(0, line - 1);
    i <= Math.min(starts.length - 1, line + 1);
    i++
  ) {
    const row = text
      .slice(starts[i], starts[i + 1])
      .replace(/[\r\n\u2028\u2029]+$/, '')
    const start =
      i === line
        ? Math.max(0, Math.min(row.length - width, column - width / 2))
        : 0
    const part = row.slice(start, start + width)

    lines.push(
      `${i === line ? '>' : ' '} ${i + 1} | ${start ? '…' : ''}${part}${start + width < row.length ? '…' : ''}`,
    )
  }

  return lines.join('\n')
}

/**
 * Recognize dependency paths in npm and uni-app builds.
 * @param file - Source or generated file path.
 * @returns Package name including its scope, if present.
 */
export function dependencyName(file: string) {
  // For nested installs and pnpm's virtual store, read the actual package name after the innermost node_modules.
  const path = file
    .replaceAll('\\', '/')
    .split(/(?:^|\/)(?:node[_-]modules|miniprogram_npm)\//)

  return path.length > 1
    ? /^((?:@[^/]+\/)?[^/.][^/]*)/.exec(path.at(-1) ?? '')?.[1]
    : undefined
}

/**
 * Follow local intermediate maps while preserving the last usable segment.
 * @param map - Initial map attached to the generated file.
 * @param loc - One-based diagnostic position.
 * @param context - Include the final embedded source excerpt.
 * @returns Deepest mapped location, stopping on cycles and missing segments.
 */
function traceOriginal(
  map: TraceMap | undefined,
  loc: Location,
  context: boolean,
) {
  let current = map
  let position = loc
  let result: ReturnType<typeof original>
  const seen = new Set<TraceMap>()

  // Limit work even for builds containing a long chain of distinct maps.
  while (current && !seen.has(current) && seen.size < 16) {
    seen.add(current)
    const step = original(current, position, context)

    if (!step) {
      break
    }

    result = step
    position = step.source
    current = nextMap(current, position.file)
  }

  return result
}

/**
 * Combine source location and dependency information.
 * @param map - Source map for the file.
 * @param loc - Position in the generated file.
 * @param context - Include embedded source lines in the finding.
 * @returns Available provenance fields.
 */
export function provenance(
  map: TraceMap | undefined,
  loc: Location,
  context = false,
) {
  const mapped = traceOriginal(map, loc, context)
  const dependency =
    dependencyName(mapped?.source.file ?? '') ?? dependencyName(loc.file)

  return {
    ...mapped,
    ...(dependency !== undefined ? { dependency } : {}),
  }
}

/**
 * Extend the line index only through the requested context, reusing earlier
 * offsets when source map segments refer to lines in nonmonotonic order.
 * @param text - Embedded source of one mapped file.
 * @returns Lookup of line starts including the end of the following line.
 */
function sourceIndex(text: string) {
  const starts = [0]
  const breaks = /\r\n?|\n|\u2028|\u2029/g
  let complete = false

  return (line: number) => {
    // The line after the excerpt supplies the slice boundary for its last row.
    while (!complete && starts.length <= line + 2) {
      if (breaks.test(text)) {
        starts.push(breaks.lastIndex)
      } else {
        complete = true
      }
    }

    return starts
  }
}
