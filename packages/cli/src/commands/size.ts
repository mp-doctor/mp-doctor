import process from 'node:process'
import { analyze, resolveConfig } from '@mp-doctor/core'
import type { PlatformRegistry, Report, SizeAnalysis } from '@mp-doctor/types'
import type { cac } from 'cac'
import { advice } from '../../../../internal/size-advice'
import { readOptions } from '../config'

/**
 * Format optional graph summaries independently of the largest file list.
 * @param sizes - Size report with optional attribution.
 * @returns Terminal lines for the requested graph details.
 */
function formatReferences(sizes: SizeAnalysis) {
  const sources = sizes.mainPackageSources ?? []
  const crossings = sizes.packageReferences ?? []

  return [
    ...(sources.length ? ['Main package sources'] : []),
    ...sources.map(
      item => `  ${item.bytes} B  ${item.file} <- ${item.entries.join(', ')}`,
    ),
    ...(crossings.length ? ['Cross-package references'] : []),
    ...crossings.map(
      item =>
        `  ${item.from || 'Main package'} -> ${item.to || 'Main package'}  ${item.references} references, ${item.files} files, ${item.bytes} B`,
    ),
  ]
}

/**
 * Include every package even if its budget is unset.
 * @param packages - Raw byte counts by package root.
 * @param sizes - Budget limits, dependency sizes, largest files and duplicate groups.
 * @returns A terminal summary with byte counts.
 */
function formatSize(packages: Report['packages'], sizes: SizeAnalysis) {
  const dependencies = sizes.dependencies ?? []

  return [
    `Total  ${usage(sizes.totalBytes, sizes.totalBudget)}`,
    ...Object.entries(packages).map(
      ([name, bytes]) =>
        `${name || 'Main package'}  ${usage(bytes, sizes.budgets[name])}`,
    ),
    ...(dependencies.length
      ? [
          'Dependencies by size',
          ...dependencies.map(item => `  ${item.bytes} B  ${item.name}`),
        ]
      : []),
    ...(sizes.recommendations
      ? [
          'Optimization suggestions (independent estimates)',
          ...sizes.recommendations.map(item => {
            const { action, details } = advice(item)

            return [
              `  [${item.status ?? 'unassessed'}] ${item.estimatedBytes} B (${item.scope})  ${action}  ${item.files.join(', ')}`,
              ...details.map(line => `    ${line}`),
            ].join('\n')
          }),
        ]
      : []),
    ...formatReferences(sizes),
    sizes.fileSizes ? 'All files' : 'Largest files',
    ...(sizes.fileSizes ?? sizes.largestFiles).map(
      item => `  ${item.bytes} B  ${item.file}`,
    ),
    `Duplicate assets  ${sizes.duplicateBytes ?? 0} B redundant`,
    ...(sizes.duplicateAssets ?? []).map(
      group => `  ${group.redundantBytes} B  ${group.files.join(', ')}`,
    ),
  ].join('\n')
}

/**
 * Run a read-only size query using configured budgets without writing reports or baselines.
 * @param cli - Current command registry.
 * @param platforms - Available platform adapters.
 */
export function registerSize(
  cli: ReturnType<typeof cac>,
  platforms: PlatformRegistry,
) {
  cli
    .command(
      'size [outDir]',
      'Show package budgets, dependencies by size, largest files and duplicate assets',
    )
    .option('-c, --config <path>', 'Path to the config file')
    .option('--platform <platform>', 'Target platform')
    .option('--include-file-sizes', 'Include all selected file sizes')
    .option(
      '--include-references',
      'Show main package sources, cross-package references and migration suggestions',
    )
    .option('--json', 'Print structured size analysis')
    .action(async (dir: string | undefined, raw: { json?: boolean }) => {
      const options = await readOptions(raw, dir)
      const { config, ruleMetadata } = resolveConfig(platforms, options)
      const performance = Object.entries(config.rules).filter(
        ([id]) =>
          ruleMetadata[id]?.meta.category === 'performance' &&
          !id.startsWith('mp/'),
      )

      delete options.baseline
      delete options.updateBaseline

      const { packages, platform, sizeAnalysis } = analyze(platforms, {
        ...options,
        extends: [],
        autoDowngrade: false,
        reports: [],
        reportOptions: options.reportOptions ?? {},
        rules: {
          ...Object.fromEntries(performance),
          'mp/duplicate-asset': 'warn',
        },
      })

      if (sizeAnalysis) {
        const text =
          raw.json === true
            ? JSON.stringify({ platform, packages, sizeAnalysis }, null, 2)
            : formatSize(packages, sizeAnalysis)

        process.stdout.write(`${text}\n`)
      }
    })
}

/**
 * Format the optional budget in bytes and flag any excess.
 * @param bytes - Selected artifact size.
 * @param limit - Configured budget in bytes.
 * @returns Usage text for the project or one package.
 */
function usage(bytes: number, limit?: number) {
  return limit === undefined
    ? `${bytes} B`
    : `${bytes} B / ${limit} B${bytes > limit ? ' (over budget)' : ''}`
}
