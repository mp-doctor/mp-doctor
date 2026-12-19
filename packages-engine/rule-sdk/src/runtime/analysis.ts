import type {
  DuplicateAssetGroup,
  MatchEmitter,
  PlatformContext,
  Reference,
  RuleFile,
} from '@mp-doctor/types'
import { createReferenceGraph } from '../references'
import type { createRunner } from './runner'

/**
 * Rule instances that share project-level data for a single scan.
 */
type Runner = ReturnType<typeof createRunner>

/**
 * Delay hashing the first asset of each size until another candidate appears.
 * Retain paths and digests only, never the binary contents.
 * @param runners - Rules subscribed to duplicate copies.
 * @returns A visitor and the groups collected so far.
 */
function duplicateIndex(runners: Runner[]) {
  const first = new Map<
    number,
    { filename: string; digest: () => string } | null
  >()
  const groups = new Map<string, DuplicateAssetGroup>()
  const duplicates: DuplicateAssetGroup[] = []

  function visit(file: RuleFile, emit: MatchEmitter) {
    const { filename, size, digest } = file

    if (!size || !digest || /\.map$/i.test(filename)) {
      return
    }

    const candidate = first.get(size)

    if (candidate === undefined) {
      first.set(size, { filename, digest })

      return
    }

    if (candidate) {
      groups.set(candidate.digest(), {
        files: [candidate.filename],
        bytes: size,
        redundantBytes: 0,
      })
      first.set(size, null)
    }

    const key = digest()
    const group = groups.get(key)

    if (!group) {
      groups.set(key, { files: [filename], bytes: size, redundantBytes: 0 })

      return
    }

    if (!group.redundantBytes) {
      duplicates.push(group)
    }

    group.files.push(filename)
    group.redundantBytes += size

    for (const runner of runners) {
      runner.duplicateAsset?.(file, group.files[0], emit)
    }
  }

  return {
    duplicates,
    visit(file: RuleFile, emit: MatchEmitter) {
      if (file.kind === 'asset') {
        visit(file, emit)
      }
    },
  }
}

/**
 * Apply every selected budget independently and display the tightest limit per package.
 * @param runners - Active rules, in registration order.
 * @param fallback - Project-wide per-package limit, if configured.
 * @returns The budget table and a checker to run after all files have been counted.
 */
function sizeLimits(runners: Runner[], fallback: number | undefined) {
  const budgets = new Map<string, number>()
  const rules = runners.flatMap(({ budget }) => {
    if (!budget) {
      return []
    }

    const limit =
      budget.maxBytes ?? (budget.scope === 'package' ? fallback : undefined)

    return limit === undefined ? [] : [{ budget, limit }]
  })
  let totalBudget: number | undefined

  function check(
    sizes: Map<string, number>,
    collect: (pkg: string) => MatchEmitter,
  ) {
    for (const { budget, limit } of rules) {
      const { scope } = budget

      if (scope === 'total') {
        totalBudget = Math.min(totalBudget ?? limit, limit)
        const total = [...sizes.values()].reduce((sum, size) => sum + size, 0)

        budget.check(total, limit, collect(''))
        continue
      }

      for (const [name, bytes] of sizes) {
        if (scope === 'package' || name === '') {
          budgets.set(name, Math.min(budgets.get(name) ?? limit, limit))
          budget.check(bytes, limit, collect(name))
        }
      }
    }
  }

  return {
    budgets,
    get totalBudget() {
      return totalBudget
    },
    check,
  }
}

/**
 * Allocate indexes only for subscribed rules or an explicit reference export.
 * @param runners - Active rules in this session.
 * @param context - Project options and optional platform reference sink.
 * @returns Analysis state shared by file visitors and end hooks.
 */
export function projectAnalysis(runners: Runner[], context: PlatformContext) {
  const subscribers = runners.filter(runner => runner.references)
  const references: Reference[] | undefined =
    context.includeReferences === true ||
    subscribers.length ||
    context.recordReference
      ? []
      : undefined
  const assets = runners.filter(runner => runner.duplicateAsset)
  const duplicates = assets.length ? duplicateIndex(assets) : undefined
  const limits = sizeLimits(runners, context.maxPackageBytes)

  return {
    references,
    duplicates,
    limits,
    context: references
      ? {
          ...context,
          recordReference(reference: Reference) {
            references.push(reference)
            context.recordReference?.(reference)
          },
        }
      : context,
    finish() {
      if (!references) {
        return
      }

      // Style and manifest visitors process different syntax groups in separate passes.
      references.sort((a, b) => {
        if (a.from === b.from) {
          return a.offset - b.offset
        }

        return a.from < b.from ? -1 : 1
      })

      if (subscribers.length) {
        const graph = createReferenceGraph(references)

        for (const runner of subscribers) {
          runner.references?.(graph)
        }
      }
    },
  }
}
