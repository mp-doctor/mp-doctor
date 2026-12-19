import process from 'node:process'
import type { Finding, Report } from '@mp-doctor/types'
import { colors, stripAnsi } from 'consola/utils'
import {
  ignoreLines,
  countLabel,
  position,
  supportText,
  scriptContext,
} from './format'

/**
 * consola enables color by default in some CI and Windows environments. Keep color in redirected output only when explicitly requested.
 * @param text - Report colored according to terminal capabilities.
 * @returns Report text suitable for standard output.
 */
function formatOutput(text: string) {
  const force = process.env['FORCE_COLOR']
  const color =
    process.argv.includes('--color') ||
    (force === undefined ? process.stdout.isTTY : force !== '0')

  return color ? text : stripAnsi(text)
}

/**
 * Add supporting locations and the suggestion for the displayed occurrence.
 * @param lines - Terminal lines accumulated so far.
 * @param first - Representative finding for this group.
 */
function appendDetails(lines: string[], first: Finding) {
  if (first.source) {
    lines.push(`  Generated  ${position(first)}`)
  }

  for (const related of first.relatedLocations ?? []) {
    lines.push(
      `  ${related.message ?? 'Related'}  ${position(related.source ?? related)}${related.source ? `  Generated  ${position(related)}` : ''}`,
    )
  }

  if (first.severity !== 'info') {
    lines.push(`  ${first.suggestion}`)
  }
}

/**
 * Summarize occurrences and file counts by feature and show locations of new risks first.
 * @param report - Results of this scan.
 * @returns Terminal report.
 */
export function formatConsoleReport(report: Report) {
  const groups = new Map<string, Finding[]>()
  const styles = {
    error: colors.red,
    warn: colors.yellow,
    info: colors.blue,
    new: colors.bold,
    existing: colors.dim,
    resolved: colors.green,
  }
  const lines = [
    `${colors.bold('mp-doctor')}  ${report.platform}  ${countLabel(report.files, 'file')}  ${colors.dim(JSON.stringify(report.targets))}`,
  ]

  if (report.sizeAnalysis) {
    const { totalBytes, duplicateBytes } = report.sizeAnalysis

    lines.push(
      `Build size  ${totalBytes} B${duplicateBytes === undefined ? '' : `  Duplicate assets  ${duplicateBytes} B redundant`}`,
    )
  }

  function total(key: keyof Report['summary']) {
    const value = report.summary[key]

    return value === 0 ? colors.dim(value) : styles[key](value)
  }

  for (const item of report.findings) {
    const key = `${item.severity}  ${item.rule}  ${item.feature}`
    const group = groups.get(key) ?? []

    group.push(item)
    groups.set(key, group)
  }

  for (const group of groups.values()) {
    const first = group.find(item => !item.existing) ?? group[0]

    if (!first) {
      continue
    }

    const count = new Set(group.map(item => item.file)).size
    const level = styles[first.severity](first.severity)
    const location = colors.cyan(position(first.source ?? first))

    lines.push(
      `${level}  ${first.rule}  ${first.feature}  ${countLabel(group.length, 'occurrence')} in ${countLabel(count, 'file')}  ${location}  ${supportText(first)}  ${scriptContext(first)}`.trimEnd(),
    )

    appendDetails(lines, first)
  }

  lines.push(
    ...ignoreLines(report),
    `Errors ${total('error')}  Warnings ${total('warn')}  Info ${total('info')}  New ${total('new')}  Existing ${total('existing')}  Resolved ${total('resolved')}`,
  )

  return formatOutput(lines.join('\n'))
}
