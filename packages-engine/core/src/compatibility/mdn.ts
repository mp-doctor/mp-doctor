import { createRequire } from 'node:module'
import type { CompatStatement } from '@mdn/browser-compat-data'

/**
 * Resolve the full dataset only during the build or when an extension requests an unbundled key.
 */
const loadData = createRequire(import.meta.url)

/**
 * Check an intermediate node on an MDN data path.
 * @param value - Node to inspect.
 * @returns Whether the node supports lookup by property name.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/**
 * Check whether an MDN node contains a browser support table.
 * @param value - MDN data node.
 * @returns Whether the node is a compatibility entry.
 */
function isCompatibility(value: unknown): value is CompatStatement {
  return isRecord(value) && isRecord(value['support'])
}

/**
 * Select the documentation link and the two supported browsers for a rule.
 * @param key - Dot-separated path in MDN data.
 * @returns Recorded support data, if available.
 */
export function readCompatibility(key: string) {
  let entry: unknown = loadData('@mdn/browser-compat-data')

  for (const part of key.split('.')) {
    if (!isRecord(entry)) {
      return undefined
    }

    entry = entry[part]
  }

  if (!isRecord(entry)) {
    return undefined
  }

  const data = entry['__compat']

  if (!isCompatibility(data)) {
    return undefined
  }

  const { chrome, safari_ios } = data.support

  return {
    mdn_url: data.mdn_url,
    support: { chrome, safari_ios },
  }
}
