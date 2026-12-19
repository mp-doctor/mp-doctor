import type {
  PackageProjection,
  SizeReason,
  SizeRecommendation,
} from '../packages-engine/types/src/analysis'

/**
 * Shared explanations for terminal output and offline reports.
 */
const explanations: Record<SizeReason['code'], string> = {
  'dynamic-reference': 'Verify computed paths',
  'package-boundary': 'Package rules forbid this reference after migration',
  'budget-exceeded': 'Destination exceeds its budget',
  'unknown-policy': 'Verify package boundaries with the platform',
  'retained-copy': 'Keep a local copy for package isolation',
  overlap: 'Reserved for migration',
  'destination-exists': 'Destination already exists',
}

/**
 * Display raw bytes so exact budget boundaries remain visible.
 * @param name - Package label.
 * @param projection - Independent simulation for this group.
 * @returns Before, after and any budget excess.
 */
function projected(name: string, projection: PackageProjection) {
  const { before, after, budget, excessBytes } = projection
  const limit = budget === undefined ? '' : ` / ${budget} B`
  const excess = excessBytes ? ` (${excessBytes} B over budget)` : ''

  return `${name} ${before} B → ${after} B${limit}${excess}`
}

/**
 * Format plain text for both current assessments and older ungraded actions.
 * @param item - Size recommendation from a scan or saved report.
 * @returns Action label and evidence lines for the renderer to escape.
 */
export function advice(item: SizeRecommendation) {
  const details = (item.reasons ?? []).map(reason =>
    [explanations[reason.code], reason.file].filter(Boolean).join(' · '),
  )

  if (item.kind === 'deduplicate') {
    if (item.theoreticalBytes !== undefined) {
      details.push(`Theoretical savings ${item.theoreticalBytes} B`)
    }

    if (item.retainedFiles) {
      details.push(`Keep ${item.retainedFiles.join(', ')}`)
    }

    return {
      action: 'Merge identical assets',
      details,
    }
  }

  if (item.projection) {
    details.push(
      projected('Main', item.projection.main),
      projected(item.target, item.projection.target),
      'Total unchanged',
    )
  }

  const label =
    item.dependencies?.join(', ') ??
    item.dependency ??
    (item.files.length > 1 ? 'files' : 'file')

  return {
    action: `Move ${label} to ${item.target}`,
    details,
  }
}
