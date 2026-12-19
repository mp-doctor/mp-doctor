import { definePreset } from '@mp-doctor/rule-sdk'
import type { RuleDefinition, RuleConfig, RuleMeta } from '@mp-doctor/types'

/**
 * Generate presets from registered rules and retain automatic downgrades for guarded and supported features.
 * @param definitions - Shared, platform and custom rules eligible for official presets.
 * @returns Official presets available by name.
 * @example
 * ```typescript
 * import { createPresets } from '@mp-doctor/presets'
 * import { rules } from '@mp-doctor/rules'
 * const { recommended } = createPresets(rules)
 * ```
 */
export function createPresets(definitions: Record<string, RuleDefinition>) {
  const entries = Object.entries(definitions)

  function select(
    include: (meta: RuleMeta, id: string) => boolean,
    strict = false,
  ) {
    const rules: Record<string, RuleConfig> = {}

    for (const [id, { meta }] of entries) {
      if (include(meta, id)) {
        rules[id] = strict ? 'error' : (meta.defaultSeverity ?? 'warn')
      }
    }

    return definePreset({ rules, autoDowngrade: !strict })
  }

  return {
    recommended: select(meta => meta.recommended !== false),
    strict: select(() => true, true),
    compatibility: select(meta => meta.category === 'compatibility'),
    performance: select(meta => meta.category === 'performance'),
    quality: select(meta => meta.category === 'quality'),
    production: select(meta =>
      ['quality', 'performance'].includes(meta.category),
    ),
    size: select(
      (meta, id) =>
        meta.category === 'performance' ||
        [
          'mp/duplicate-script',
          'mp/multiple-dependency-versions',
          'mp/duplicate-dependency',
          'mp/unused-asset',
        ].includes(id),
    ),
    legacy: select(
      (meta, id) => meta.category === 'compatibility' || id === 'parse/error',
    ),
    all: select(() => true),
  }
}
