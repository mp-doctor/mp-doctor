import { lstatSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { REPORT_FILES } from '../../../../internal/report'
import type { ResolvedOptions } from './resolve'

/**
 * Compare missing paths using the case rules of their existing parent.
 * Probe a different spelling of the same directory without creating a test file.
 * @param directory - Canonical path of the nearest existing directory.
 * @returns Whether a case variant resolves to the same directory.
 */
function ignoresCase(directory: string): boolean {
  const name = basename(directory)
  const variant =
    name === name.toLowerCase() ? name.toUpperCase() : name.toLowerCase()

  if (name === variant) {
    const parent = dirname(directory)

    return parent !== directory && ignoresCase(parent)
  }

  const other = statSync(join(dirname(directory), variant), {
    throwIfNoEntry: false,
  })
  const current = statSync(directory)

  return other?.dev === current.dev && other.ino === current.ino
}

/**
 * Resolve links in the existing part of an output path before creating directories.
 * @param path - Absolute path of a report directory, report file or baseline.
 * @returns Physical destination, including any components yet to be created.
 */
function destination(path: string) {
  let parent = path

  // A dangling link must fail realpath instead of being treated as a missing directory.
  while (!lstatSync(parent, { throwIfNoEntry: false })) {
    const next = dirname(parent)

    if (next === parent) {
      throw new Error(`Output root not found: ${path}`)
    }

    parent = next
  }

  const physical = realpathSync.native(parent)

  if (parent === path) {
    return physical
  }

  if (!statSync(physical).isDirectory()) {
    throw new Error(`Output parent must be a directory: ${parent}`)
  }

  const rest = relative(parent, path)

  return join(physical, ignoresCase(physical) ? rest.toLowerCase() : rest)
}

/**
 * Check both the configured paths and their physical locations.
 * @param outDir - Build directory.
 * @param file - Potential output path.
 */
function assertOutsideOutDir(outDir: string, file: string) {
  const path = relative(outDir, file)

  if (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`)) {
    throw new Error(
      `Reports and baselines must be outside the build directory: ${file}`,
    )
  }
}

/**
 * Avoid overwriting a build artifact or baseline through another hard link.
 * @param file - Physical path of a report or baseline.
 * @param write - Whether the scan will replace the file contents.
 */
function checkFile(file: string, write: boolean) {
  const existing = statSync(file, { throwIfNoEntry: false })

  if (existing && !existing.isFile()) {
    throw new Error(`Expected a regular output file: ${file}`)
  }

  if (write && existing && existing.nlink > 1) {
    throw new Error(
      `Cannot overwrite an output file with multiple hard links: ${file}`,
    )
  }
}

/**
 * A baseline can be shared across scans, but no file can double as a directory.
 * @param files - Physical paths of all selected reports and baselines.
 */
function validateOutputFiles(files: ReadonlySet<string>) {
  for (const file of files) {
    for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
      if (files.has(dir)) {
        throw new Error(`Output file conflicts with a directory: ${dir}`)
      }
    }
  }
}

/**
 * Reserve all output paths before any scan can write to a shared baseline.
 * @param jobs - Resolved scans in execution order.
 */
export function validatePaths(...jobs: ResolvedOptions[]) {
  const builds = jobs.map(({ outDir }) => {
    if (statSync(outDir, { throwIfNoEntry: false })?.isDirectory() !== true) {
      throw new Error(`Build directory not found: ${outDir}`)
    }

    return {
      outDir,
      physical: realpathSync.native(outDir),
    }
  })
  const directories = new Set<string>()
  const files = new Set<string>()

  function checked(path: string) {
    const resolved = destination(path)

    for (const { outDir, physical } of builds) {
      assertOutsideOutDir(outDir, path)
      assertOutsideOutDir(physical, resolved)
    }

    return resolved
  }

  for (const { reports, reportDir } of jobs) {
    const formats = new Set(reports.filter(format => format !== 'console'))

    if (!formats.size) {
      continue
    }

    const dir = checked(reportDir)

    if (directories.has(dir)) {
      throw new Error(
        `Duplicate report directory: ${reportDir}. Use {platform} in reportDir.`,
      )
    }

    directories.add(dir)

    for (const format of formats) {
      const path = checked(join(reportDir, REPORT_FILES[format]))

      if (files.has(path)) {
        throw new Error(`Duplicate report file: ${path}`)
      }

      checkFile(path, true)
      files.add(path)
    }
  }

  const baselines = new Set<string>()

  for (const { baseline, updateBaseline } of jobs) {
    if (baseline === undefined) {
      continue
    }

    const path = checked(baseline)

    if (files.has(path)) {
      throw new Error(`Baseline conflicts with a report file: ${baseline}`)
    }

    checkFile(path, updateBaseline === true)
    baselines.add(path)
  }

  validateOutputFiles(files.union(baselines))
}
