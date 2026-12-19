import { escapeHtml } from './html/escape'

/**
 * Keep build-controlled text on a single line and prevent Markdown links, mentions and tables.
 * @param text - Untrusted report cell.
 * @returns Escaped text with a bounded display length for job summaries.
 */
export function markdownCell(text: string) {
  return escapeHtml(text.slice(0, 180).replace(/[\r\n\t]+/g, ' ')).replace(
    /[|\\`*_[\]~@]/g,
    char => `&#${char.charCodeAt(0)};`,
  )
}

/**
 * Limit each table independently so large reports do not overwhelm a job summary.
 * @param columns - Fixed headings.
 * @param rows - Plain text rows in comparison order.
 * @returns A GitHub-flavored Markdown table with an optional omission count.
 */
export function markdownTable(columns: string[], rows: string[][]) {
  if (!rows.length) {
    return ''
  }

  const limit = 50

  return [
    `| ${columns.join(' | ')} |`,
    `| ${columns.map(() => '---').join(' | ')} |`,
    ...rows
      .slice(0, limit)
      .map(row => `| ${row.map(markdownCell).join(' | ')} |`),
    ...(rows.length > limit
      ? [`\n${rows.length - limit} more rows omitted.`]
      : []),
  ].join('\n')
}
