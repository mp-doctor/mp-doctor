import type { createRuleSession } from '@mp-doctor/rule-sdk/runtime'
import type {
  ArtifactSize,
  DependencySize,
  FileKind,
  SizeAnalysis,
  ReportOptions,
} from '@mp-doctor/types'
import { dependencyName } from '../diagnostics/location'
import { assess } from './assessment'
import { attribution } from './attribution'

/**
 * Count each artifact once under its innermost emitted dependency, without opening the file.
 * @returns Streaming counters and a stable ranking, with equal sizes ordered by npm name.
 */
function dependencySizes() {
  const groups = new Map<
    string,
    {
      name: string
      files: number
      bytes: number
      byPackage: Map<string, number>
    }
  >()

  function record({ file, bytes, package: owner }: ArtifactSize) {
    const name = dependencyName(file)

    if (name === undefined) {
      return
    }

    const group = groups.get(name) ?? {
      name,
      files: 0,
      bytes: 0,
      byPackage: new Map<string, number>(),
    }

    group.files++
    group.bytes += bytes
    group.byPackage.set(owner, (group.byPackage.get(owner) ?? 0) + bytes)
    groups.set(name, group)
  }

  return {
    record,
    ranking(): DependencySize[] {
      return [...groups.values()]
        .map(({ name, files, bytes, byPackage }) => ({
          name,
          files,
          bytes,
          byPackage: Object.fromEntries(byPackage),
        }))
        .toSorted((a, b) => b.bytes - a.bytes || (a.name < b.name ? -1 : 1))
    },
  }
}

/**
 * Combine independent actions without adding overlapping estimates together.
 * @param files - Selected artifacts when reference collection is enabled.
 * @param session - Completed rules and platform policy.
 * @param paths - All indexed paths, including excluded files.
 * @param dynamic - First possible dynamic load in scan order.
 * @returns Graph summaries and ranked suggestions when available.
 */
function optimization(
  files: ArtifactSize[] | undefined,
  session: ReturnType<typeof createRuleSession>,
  paths: ReadonlySet<string>,
  dynamic: string | undefined,
) {
  const { moves, ...graph } = files
    ? attribution(files, session.references ?? [])
    : { moves: [] }
  const { duplicateAssets } = session
  const recommendations = assess(session, moves, paths, dynamic)

  return {
    ...graph,
    ...(duplicateAssets && {
      duplicateAssets: duplicateAssets.toSorted(
        (a, b) => b.redundantBytes - a.redundantBytes,
      ),
      duplicateBytes: duplicateAssets.reduce(
        (sum, group) => sum + group.redundantBytes,
        0,
      ),
    }),

    ...(recommendations.length && { recommendations }),
  }
}

/**
 * Accumulate selected bytes even on cache hits, retaining only the ten largest paths by default.
 * @param paths - All indexed build paths.
 * @param options - Requested file and dependency details.
 * @returns A streaming counter and a report builder for the completed rule session.
 */
export function createSizeAnalysis(
  paths: ReadonlySet<string>,
  options?: ReportOptions,
) {
  const files: ArtifactSize[] | undefined =
    options?.includeFileSizes === true || options?.includeReferences === true
      ? []
      : undefined
  const dynamic = new Set<string>()
  const byPackage = new Map<string, Partial<Record<FileKind, number>>>()
  const dependencies = dependencySizes()
  const largestFiles: ArtifactSize[] = []
  let totalBytes = 0

  function record(item: ArtifactSize) {
    const { package: pkg, kind, bytes } = item
    const counts = byPackage.get(pkg) ?? {}

    files?.push(item)
    dependencies.record(item)
    totalBytes += bytes
    counts[kind] = (counts[kind] ?? 0) + bytes
    byPackage.set(pkg, counts)

    if (largestFiles.length === 10 && bytes <= (largestFiles[9]?.bytes ?? 0)) {
      return
    }

    largestFiles.push(item)
    largestFiles.sort((a, b) => b.bytes - a.bytes)

    if (largestFiles.length > 10) {
      largestFiles.pop()
    }
  }

  function finish(session: ReturnType<typeof createRuleSession>): SizeAnalysis {
    const { budgets, totalBudget } = session

    return {
      totalBytes,
      byPackage: Object.fromEntries(byPackage),
      largestFiles,
      ...(files && options?.includeFileSizes === true && { fileSizes: files }),
      ...optimization(
        options?.includeReferences === true ? files : undefined,
        session,
        paths,
        dynamic.values().next().value,
      ),
      dependencies: dependencies.ranking(),
      budgets: Object.fromEntries(budgets),
      ...(totalBudget !== undefined && { totalBudget }),
    }
  }

  return {
    hooks:
      options?.includeReferences === true
        ? { recordDynamicLoad: (file: string) => dynamic.add(file) }
        : {},
    dynamic,
    record,
    finish,
  }
}
