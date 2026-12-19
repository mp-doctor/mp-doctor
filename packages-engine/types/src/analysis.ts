import type { FileKind } from './rule'

/**
 * Static dependency categories shared by analyzers and platform adapters.
 */
export type ReferenceKind =
  | 'import'
  | 'require'
  | 'component'
  | 'template'
  | 'style'
  | 'asset'
  | 'route'

/**
 * One resolved dependency occurrence, including repeated uses of the same file.
 */
export interface Reference {
  /**
   * Referring artifact relative to the build root.
   */
  from: string
  /**
   * Resolved artifact relative to the build root.
   */
  to: string
  /**
   * How the source references the target.
   */
  kind: ReferenceKind
  /**
   * Zero-based UTF-16 offset in the referring file, excluding its BOM.
   */
  offset: number
}

/**
 * File lookups for a completed scan. An absent key has no matching edges.
 */
export interface ReferenceGraph {
  /**
   * References grouped by source path.
   */
  outgoing: ReadonlyMap<string, readonly Reference[]>
  /**
   * References grouped by resolved target path.
   */
  incoming: ReadonlyMap<string, readonly Reference[]>
}

/**
 * An independently enforced byte limit from an enabled rule.
 */
export interface SizeBudget {
  /**
   * Whether to check each package, only the main package or the entire build.
   */
  scope: 'package' | 'main' | 'total'
  /**
   * Maximum selected bytes. Only per-package checks inherit maxPackageBytes.
   */
  maxBytes: number | undefined
}

/**
 * Original size and ownership of a selected build artifact.
 */
export interface ArtifactSize {
  /**
   * Build-relative path.
   */
  file: string
  /**
   * Empty for the main package.
   */
  package: string
  /**
   * Artifact type assigned by the scanner.
   */
  kind: FileKind
  /**
   * Original file length in bytes.
   */
  bytes: number
}

/**
 * Equal nonempty assets grouped by content across all packages.
 */
export interface DuplicateAssetGroup {
  /**
   * Paths in scan order, including the first copy.
   */
  files: [string, ...string[]]
  /**
   * Bytes per copy.
   */
  bytes: number
  /**
   * Bytes occupied by all copies beyond the first.
   */
  redundantBytes: number
}

/**
 * Selected build artifacts attributed to one npm name across all installations.
 */
export interface DependencySize {
  /**
   * Innermost npm package name, including its scope.
   */
  name: string
  /**
   * Number of selected artifacts, including source maps.
   */
  files: number
  /**
   * Combined uncompressed bytes across all package roots.
   */
  bytes: number
  /**
   * Bytes per package root. The empty key denotes the main package.
   */
  byPackage: Record<string, number>
}

/**
 * Build directory measurements before platform processing or compression.
 */
export interface SizeAnalysis {
  /**
   * Grouped actions ranked by potential byte reduction within each scope.
   */
  recommendations?: SizeRecommendation[]
  /**
   * Total bytes of all selected files, including source maps.
   */
  totalBytes: number
  /**
   * Bytes by artifact type and package root, omitting absent types.
   */
  byPackage: Record<string, Partial<Record<FileKind, number>>>
  /**
   * Strictest enabled limit in bytes for each package with a budget.
   */
  budgets: Record<string, number>
  /**
   * Optional limit in bytes for all selected artifacts combined.
   */
  totalBudget?: number
  /**
   * Up to ten largest files, with ties in scan order.
   */
  largestFiles: ArtifactSize[]
  /**
   * All selected artifacts in scan order when includeFileSizes is enabled.
   */
  fileSizes?: ArtifactSize[]
  /**
   * Reachable main package files when includeReferences is enabled.
   */
  mainPackageSources?: MainPackageSource[]
  /**
   * Directed cross-package links when includeReferences is enabled.
   */
  packageReferences?: PackageReference[]
  /**
   * npm installations grouped by name in descending size order. Older reports may omit this field.
   */
  dependencies?: DependencySize[]
  /**
   * Groups of byte-identical assets, omitted when duplicate detection is disabled.
   */
  duplicateAssets?: DuplicateAssetGroup[]
  /**
   * Bytes beyond the first copy of each group, omitted when duplicate detection is disabled.
   */
  duplicateBytes?: number
}

/**
 * Limits for exploring incoming reference paths in a large graph.
 */
export interface ReferenceChainOptions {
  /**
   * Maximum number of returned paths.
   * @default 50
   */
  limit?: number
  /**
   * Maximum edges per path.
   * @default 100
   */
  maxDepth?: number
}

/**
 * One path in source-to-target order.
 */
export interface ReferenceChain {
  /**
   * Occurrences including the closing edge when a cycle is encountered.
   */
  references: Reference[]
  /**
   * Reason traversal stopped at the first file.
   */
  reason: 'root' | 'cycle' | 'depth'
}

/**
 * Bounded reverse traversal of a static dependency graph.
 */
export interface ReferenceChainResult {
  /**
   * Build-relative path requested by the caller.
   */
  file: string
  /**
   * Paths in incoming reference order, empty for a file with no referrers.
   */
  chains: ReferenceChain[]
  /**
   * Whether the depth or path count limit prevented further traversal.
   */
  truncated: boolean
}

/**
 * Main package bytes attributed once, even when shared by several entries.
 */
export interface MainPackageSource {
  /**
   * Build-relative artifact path.
   */
  file: string
  /**
   * Selected file size in bytes.
   */
  bytes: number
  /**
   * Extensionless application and page roots that load this file.
   */
  entries: string[]
  /**
   * Innermost emitted npm package name, when applicable.
   */
  dependency?: string
}

/**
 * Static references between two package roots. An empty root identifies the main package.
 */
export interface PackageReference {
  /**
   * Referring package root.
   */
  from: string
  /**
   * Target package root.
   */
  to: string
  /**
   * Reference occurrences, including repeated uses.
   */
  references: number
  /**
   * Distinct selected target files.
   */
  files: number
  /**
   * Combined size of those distinct targets.
   */
  bytes: number
}

/**
 * Evidence for an action, including paths affected by platform constraints.
 */
export interface SizeReason {
  /**
   * Stable identifier for filtering explanations.
   */
  code:
    | 'dynamic-reference'
    | 'package-boundary'
    | 'budget-exceeded'
    | 'unknown-policy'
    | 'retained-copy'
    | 'overlap'
    | 'destination-exists'

  /**
   * Build-relative path involved in the decision, if applicable.
   */
  file?: string
}

/**
 * Byte projection for one migration against the current build.
 */
export interface PackageProjection {
  /**
   * Selected bytes before moving the group.
   */
  before: number
  /**
   * Selected bytes after moving the group.
   */
  after: number
  /**
   * Strictest configured package limit, if any.
   */
  budget?: number
  /**
   * Bytes above the limit after migration, zero when within budget or unset.
   */
  excessBytes: number
}

/**
 * Estimates before packaging. Assessment fields are optional for older reports.
 */
export type SizeRecommendation = {
  /**
   * Outcome of static checks for this action in isolation.
   */
  status?: 'recommended' | 'review' | 'blocked'
  /**
   * Evidence for restrictions or manual review.
   */
  reasons?: SizeReason[]
  /**
   * Selected paths involved in this action.
   */
  files: string[]
  /**
   * Potential reduction in the indicated scope, before compression.
   */
  estimatedBytes: number
} & (
  | {
      /**
       * Keep a single copy of identical assets.
       */
      kind: 'deduplicate'
      /**
       * Savings across the build.
       */
      scope: 'total'
      /**
       * Unconstrained savings if only one copy were retained.
       */
      theoreticalBytes?: number
      /**
       * Copies that must remain under this plan.
       */
      retainedFiles?: string[]
    }
  | {
      /**
       * Move application files or a complete main-package npm dependency.
       */
      kind: 'move-file' | 'move-dependency'
      /**
       * Bytes transferred out of the main package.
       */
      scope: 'main'
      /**
       * Only subpackage root that statically loads these files.
       */
      target: string
      /**
       * Emitted npm name for dependency moves.
       */
      dependency?: string
      /**
       * All npm names in this connected group.
       */
      dependencies?: string[]
      /**
       * Main and destination projections. Total build bytes remain unchanged.
       */
      projection?: { main: PackageProjection; target: PackageProjection }
    }
)
