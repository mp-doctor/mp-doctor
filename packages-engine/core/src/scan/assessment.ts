import type { createRuleSession } from '@mp-doctor/rule-sdk/runtime'
import type {
  DuplicateAssetGroup,
  SizeRecommendation,
  SizeReason,
  Reference,
  PackageProjection,
} from '@mp-doctor/types'

/**
 * Completed scan with adapter-specific package boundaries and selected bytes.
 */
type Session = ReturnType<typeof createRuleSession>

/**
 * Project one package independently against its strictest configured limit.
 * @param session - Final byte counters and limits.
 * @param root - Empty for the main package.
 * @param delta - Signed bytes moved into the package.
 * @returns Before and after values, including any excess.
 */
function project(
  session: Session,
  root: string,
  delta: number,
): PackageProjection {
  const before = session.sizes.get(root) ?? 0
  const after = before + delta
  const budget = session.budgets.get(root)

  return {
    before,
    after,
    ...(budget !== undefined && { budget }),
    excessBytes: budget === undefined ? 0 : Math.max(0, after - budget),
  }
}

/**
 * Validate a boundary edge after replacing the package of its moving endpoint.
 * @param session - Platform ownership and sharing policy.
 * @param edge - Load crossing the group boundary.
 * @param file - Moving endpoint.
 * @param target - Proposed package root.
 * @returns Whether the platform explicitly forbids this load.
 */
function illegal(
  session: Session,
  edge: Reference,
  file: string,
  target: string,
) {
  const from = file === edge.from ? target : session.owner(edge.from)
  const to = file === edge.to ? target : session.owner(edge.to)

  return session.canReferencePackage?.(from, to) === false
}

/**
 * Give hard constraints precedence over review hints.
 * @param blocked - Whether a hard constraint prevents this action.
 * @param review - Whether some inputs need manual verification.
 * @returns Public recommendation status.
 */
function status(blocked: boolean, review: boolean) {
  if (blocked) {
    return 'blocked' as const
  }

  return review ? ('review' as const) : ('recommended' as const)
}

/**
 * Recheck every incoming and outgoing static edge with the group at its destination.
 * @param session - Adapter and original package ownership.
 * @param paths - Selected artifacts and excluded paths known to the build.
 * @param edges - Load occurrences touching a candidate file.
 * @param move - Proposed destination and files moving together.
 * @returns Blocking or uncertain constraints, deduplicated by path.
 */
function boundaries(
  session: Session,
  paths: ReadonlySet<string>,
  edges: Map<string, Reference[]>,
  move: Extract<SizeRecommendation, { scope: 'main' }>,
) {
  const { target } = move
  const files = new Set(move.files)
  const reasons = new Map<string, SizeReason>()

  if (!session.canReferencePackage) {
    reasons.set('', { code: 'unknown-policy' })
  }

  for (const file of files) {
    const destination = `${target}/${file}`

    if (session.owner(destination) !== target) {
      reasons.set(destination, { code: 'package-boundary', file: destination })
    }

    if (paths.has(destination)) {
      reasons.set(destination, {
        code: 'destination-exists',
        file: destination,
      })
    }

    for (const edge of edges.get(file) ?? []) {
      const other = edge.from === file ? edge.to : edge.from

      if (files.has(other)) {
        continue
      }

      if (illegal(session, edge, file, target)) {
        reasons.set(other, { code: 'package-boundary', file: other })
      }
    }
  }

  return [...reasons.values()]
}

/**
 * Index each resolved load at both ends for linear-time group validation.
 * @param references - All occurrences, including cached edges.
 * @returns Incident loads by artifact path.
 */
function incident(references: Reference[] = []) {
  const edges = new Map<string, Reference[]>()

  for (const edge of references) {
    if (
      edge.kind === 'route' ||
      (edge.from === 'app.json' && edge.kind === 'template')
    ) {
      continue
    }

    for (const file of [edge.from, edge.to]) {
      const list = edges.get(file) ?? []

      list.push(edge)
      edges.set(file, list)
    }
  }

  return edges
}

/**
 * Reserve one existing copy per isolated root. Ordinary packages can reuse
 * a main copy when present. Never remove or share a path reserved for migration.
 * @param group - Equal-content copies in scan order.
 * @param session - Current adapter and package ownership.
 * @param reserved - Paths already assigned to viable migration groups.
 * @param dynamic - First possible computed load in scan order.
 * @returns Savings after keeping all required copies.
 */
function merge(
  group: DuplicateAssetGroup,
  session: Session,
  reserved: Set<string>,
  dynamic: string | undefined,
): SizeRecommendation {
  const reasons: SizeReason[] = []
  const retained = new Set<string>()
  const roots = new Map<string, string>()

  for (const file of group.files) {
    if (reserved.has(file)) {
      retained.add(file)
      reasons.push({ code: 'overlap', file })
      continue
    }

    const root = session.owner(file)

    if (!roots.has(root)) {
      roots.set(root, file)
    }
  }

  keepCopies(session, roots, retained, reasons)

  const estimatedBytes = group.bytes * (group.files.length - retained.size)

  if (dynamic !== undefined) {
    reasons.push({ code: 'dynamic-reference', file: dynamic })
  }

  return {
    kind: 'deduplicate',
    scope: 'total',
    files: group.files,
    estimatedBytes,
    theoreticalBytes: group.redundantBytes,
    retainedFiles: [...retained],
    reasons,
    status: status(estimatedBytes === 0, dynamic !== undefined),
  }
}

/**
 * Assess connected moves first and reserve their paths before counting asset savings.
 * @param session - Completed rule session.
 * @param moves - Connected candidate groups in scan order.
 * @param paths - All build paths, including excluded destinations.
 * @param dynamic - First possible computed load, conservatively affecting all moves.
 * @returns Actions ordered by potential reduction within the indicated scope.
 */
export function assess(
  session: Session,
  moves: SizeRecommendation[],
  paths: ReadonlySet<string>,
  dynamic: string | undefined,
) {
  const edges = moves.length
    ? incident(session.references)
    : new Map<string, Reference[]>()
  const reserved = new Set<string>()

  for (const move of moves) {
    if (move.kind === 'deduplicate') {
      continue
    }

    const target = project(session, move.target, move.estimatedBytes)

    move.projection = {
      main: project(session, '', -move.estimatedBytes),
      target,
    }
    const reasons = boundaries(session, paths, edges, move)

    if (target.excessBytes) {
      reasons.push({ code: 'budget-exceeded' })
    }

    if (dynamic !== undefined) {
      reasons.push({ code: 'dynamic-reference', file: dynamic })
    }

    move.reasons = reasons
    const blocked = reasons.some(
      reason =>
        reason.code !== 'dynamic-reference' && reason.code !== 'unknown-policy',
    )

    move.status = status(blocked, reasons.length > 0)

    if (!blocked) {
      for (const file of move.files) {
        reserved.add(file)
      }
    }
  }

  for (const group of session.duplicateAssets ?? []) {
    moves.push(merge(group, session, reserved, dynamic))
  }

  return moves.toSorted((a, b) => b.estimatedBytes - a.estimatedBytes)
}

/**
 * Reuse an existing main copy only where platform boundaries permit it.
 * @param session - Active package policy.
 * @param roots - First available copy per root.
 * @param retained - Paths that must remain available.
 * @param reasons - Explanations for constrained savings.
 */
function keepCopies(
  session: Session,
  roots: Map<string, string>,
  retained: Set<string>,
  reasons: SizeReason[],
) {
  for (const [root, file] of roots) {
    if (
      root &&
      roots.has('') &&
      session.canReferencePackage?.(root, '') === true
    ) {
      continue
    }

    retained.add(file)

    if (root && roots.size > 1) {
      reasons.push({ code: 'retained-copy', file })
    }
  }
}
