import type {
  SimpleSupportStatement,
  SupportStatement,
} from '@mdn/browser-compat-data'
import { atLeast } from '@mp-doctor/rule-sdk/runtime'
import type { Finding, Support, Targets } from '@mp-doctor/types'
import { readCompatibility } from './mdn'

/**
 * Only the browser records and documentation link are needed to produce a finding.
 */
type BrowserData = ReturnType<typeof readCompatibility>

/**
 * The package build embeds the MDN entries referenced by the built-in rules.
 */
declare const MP_DOCTOR_MDN: Record<string, BrowserData>

/**
 * Source consumers can still resolve every key from the installed dataset.
 */
const BUNDLED_MDN = typeof MP_DOCTOR_MDN === 'undefined' ? {} : MP_DOCTOR_MDN

/**
 * Use the full dataset for extension rules with additional MDN paths.
 * @param key - Dot-separated MDN feature path.
 * @returns The browser support table and reference link, if available.
 */
function lookup(key: string) {
  return Object.hasOwn(BUNDLED_MDN, key)
    ? BUNDLED_MDN[key]
    : readCompatibility(key)
}

/**
 * Check whether a browser support record requires a prefix, flag, or other adjustment.
 * @param target - Target version.
 * @param item - MDN support record.
 * @returns Support status for this record.
 */
function statusFor(target: string, item: SimpleSupportStatement): Support {
  const added = item.version_added

  if (
    added === false ||
    (item.version_removed !== undefined &&
      atLeast(target, item.version_removed))
  ) {
    return 'unsupported'
  }

  if (!atLeast(target, added.replace('≤', ''))) {
    return added.startsWith('≤') ? 'unknown' : 'unsupported'
  }

  return item.prefix !== undefined ||
    item.partial_implementation === true ||
    item.alternative_name !== undefined ||
    item.flags
    ? 'partial'
    : 'supported'
}

/**
 * Prefer the best available implementation within one browser.
 */
const BROWSER_PRIORITY: readonly Support[] = [
  'supported',
  'partial',
  'unknown',
  'unsupported',
]

/**
 * Across targets, unsupported and partial implementations take precedence over missing data.
 */
const TARGET_PRIORITY: readonly Support[] = [
  'unsupported',
  'partial',
  'unknown',
  'supported',
]

/**
 * Browsers may support a prefixed form before the standard syntax.
 * @param target - Minimum browser version.
 * @param support - MDN version records.
 * @returns Minimum version and support status for the standard syntax.
 */
function browserSupport(target: string, support?: SupportStatement) {
  if (!support) {
    return {
      status: 'unknown' as const,
      version: null,
    }
  }

  const entries = Array.isArray(support) ? support : [support]
  let status: Support | undefined

  for (const item of entries) {
    const next = statusFor(target, item)

    if (
      !status ||
      BROWSER_PRIORITY.indexOf(next) < BROWSER_PRIORITY.indexOf(status)
    ) {
      status = next
    }
  }

  const version = entries.find(
    item =>
      item.prefix === undefined &&
      !item.flags &&
      item.alternative_name === undefined,
  )?.version_added

  return {
    status: status ?? 'unknown',
    version: typeof version === 'string' ? version : null,
  }
}

/**
 * Find the lowest level of support across all targets.
 * @param support - Version information for each target.
 * @returns Support status used to determine the default severity.
 */
function overall(support: Finding['support']) {
  let status: Support | undefined

  for (const item of Object.values(support)) {
    if (
      item &&
      (!status ||
        TARGET_PRIORITY.indexOf(item.status) < TARGET_PRIORITY.indexOf(status))
    ) {
      status = item.status
    }
  }

  return status ?? 'unknown'
}

/**
 * Compute support separately for each browser.
 * @param entry - Matching MDN entry.
 * @param targets - Configured targets.
 * @returns Results for browsers with specified versions.
 */
function browsers(entry: BrowserData, targets: Targets) {
  const support: Finding['support'] = {}

  if (entry && targets.ios !== undefined) {
    support.ios = browserSupport(targets.ios, entry.support.safari_ios)
  }

  if (entry && targets.chrome !== undefined) {
    support.chrome = browserSupport(targets.chrome, entry.support.chrome)
  }

  return support
}

/**
 * An absent host capability has no minimum version, even without a target.
 * @param target - Configured base library version, if any.
 * @param version - Required version or false for an unavailable capability.
 * @returns Host support and the reportable version threshold.
 */
function hostSupport(target: string | undefined, version: string | false) {
  let status: Support = 'unknown'

  if (version === false) {
    status = 'unsupported'
  } else if (target !== undefined) {
    status = atLeast(target, version) ? 'supported' : 'unsupported'
  }

  return {
    version: version === false ? null : version,
    status,
  }
}

/**
 * Combine browser and platform version comparisons.
 * @param mdn - Compatibility data path for the rule.
 * @param targets - Minimum target versions.
 * @param key - Platform version field.
 * @param version - Minimum host version, explicit absence or exact device consensus.
 * @returns Support information and reference links.
 */
export function compatibility(
  mdn: string | undefined,
  targets: Targets,
  key: keyof Targets | undefined,
  version?: string | false | { sampled: Support },
) {
  const entry =
    mdn !== undefined &&
    (targets.ios !== undefined || targets.chrome !== undefined)
      ? lookup(mdn)
      : undefined
  const support = browsers(entry, targets)

  if (version !== undefined && key !== undefined) {
    support[key] =
      typeof version === 'object'
        ? { status: version.sampled, version: null }
        : hostSupport(targets[key], version)
  }

  return {
    support,
    status: overall(support),
    ...(entry?.mdn_url !== undefined ? { url: entry.mdn_url } : {}),
  }
}
