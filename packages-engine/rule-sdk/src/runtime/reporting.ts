import type {
  MatchEmitter,
  PluginRuleContext,
  RuleDefinition,
  RuleFile,
  RuleId,
  RuleReport,
} from '@mp-doctor/types'
import { syncResult } from './sync'

/**
 * Filter matches by rule options and fill in default descriptions for both scans and standalone tests.
 * @param id - Rule ID used in the report.
 * @param rule - Rule definition.
 * @param options - Validated rule options.
 * @param details - Match details provided by the hook.
 * @returns Filtered diagnostic, or undefined if the match was ignored.
 * @example
 * ```typescript
 * import { resolveMatch } from '@mp-doctor/rule-sdk/runtime'
 * import { rules } from '@mp-doctor/rules'
 * resolveMatch('js/no-intl', rules['js/no-intl'], undefined)?.feature // 'Intl'
 * ```
 */
export function resolveMatch(
  id: RuleId,
  rule: RuleDefinition,
  options: unknown,
  details: Parameters<MatchEmitter>[2] = {},
) {
  const {
    guarded = false,
    feature = rule.meta.description,
    confidence = 'high',
    ...extra
  } = details

  if (
    rule.shouldReport &&
    !syncResult(rule.shouldReport(options, guarded), `Rule ${id} shouldReport`)
  ) {
    return undefined
  }

  return {
    ...extra,
    confidence,
    feature,
    guarded,
  }
}

/**
 * Forward only diagnostic fields so plugins cannot override the rule ID or severity.
 * @param match - Match submitted by the hook.
 * @returns Public diagnostic fields.
 */
function reportFields(match: RuleReport) {
  const {
    feature: label,
    guarded,
    confidence,
    minimum,
    url,
    phase,
    polyfill,
  } = match

  return {
    ...(label === undefined ? {} : { feature: label }),
    ...(guarded === undefined ? {} : { guarded }),
    ...(confidence === undefined ? {} : { confidence }),
    ...(minimum === undefined ? {} : { minimum }),
    ...(url === undefined ? {} : { url }),
    ...(phase === undefined ? {} : { phase }),
    ...(polyfill === undefined ? {} : { polyfill }),
  }
}

/**
 * Extract permitted report fields and substitute variables in the message template.
 * @param id - Current rule ID.
 * @param rule - Rule supplying the message template.
 * @param match - Original match reported by the hook.
 * @returns Diagnostic ready for the collector.
 */
function matchDetails(
  id: RuleId,
  rule: RuleDefinition,
  match: Parameters<PluginRuleContext['report']>[0],
) {
  const { messageId, data, file, relatedLocations, mdn } = match
  const details = {
    ...reportFields(match),
    ...(file !== undefined && { file }),
    ...(relatedLocations &&
      relatedLocations.length > 0 && { relatedLocations }),
    ...(mdn !== undefined && { mdn }),
  }

  if (messageId === undefined) {
    return details
  }

  const template = rule.meta.messages?.[messageId]

  if (typeof template !== 'string') {
    throw new Error(`Unknown message ${messageId} for rule ${id}`)
  }

  const feature = template.replace(
    /{{\s*([\w.-]+)\s*}}/g,
    (token: string, key: string) => String(data?.[key] ?? token),
  )

  return {
    ...details,
    feature,
    messageId,
  }
}

/**
 * Bind the file during lifecycle and shared event callbacks to validate locations and filter diagnostics.
 * @param id - Rule ID registered for this scan.
 * @param rule - Current rule.
 * @param options - Merged rule options.
 * @returns Report function and synchronous invocation helpers for the rule context.
 */
export function createRuleReporter(
  id: RuleId,
  rule: RuleDefinition,
  options: unknown,
) {
  let collect: MatchEmitter | undefined
  let current: RuleFile | undefined
  const report: PluginRuleContext['report'] = match => {
    if (!collect) {
      throw new Error(
        `Rule ${id} can report diagnostics only inside a synchronous hook`,
      )
    }

    validatePosition(id, match, current)
    const { offset } = match
    const details = resolveMatch(
      id,
      rule,
      options,
      matchDetails(id, rule, match),
    )

    if (details) {
      collect(id, offset, details)
    }
  }

  function invoke(
    phase: string,
    run: () => unknown,
    emit: MatchEmitter,
    file?: RuleFile,
  ) {
    collect = emit
    current = file

    try {
      syncResult(run(), phase)
    } catch (cause) {
      const location = file ? ` in ${file.filename}` : ''

      throw new Error(
        `Rule ${id} failed during ${phase}${location}: ${String(cause)}`,
        {
          cause,
        },
      )
    } finally {
      // Clear the binding as soon as the hook returns to prevent late reports from changing aggregated results.
      collect = undefined
      current = undefined
    }
  }

  return {
    report,
    invoke,
  }
}

/**
 * Keep file hooks bound to their artifact and check unnamed root reports at zero.
 * @param id - Rule submitting the match.
 * @param match - Position supplied by a synchronous hook.
 * @param current - Active file, absent for project and package hooks.
 */
function validatePosition(id: RuleId, match: RuleReport, current?: RuleFile) {
  const { offset, file } = match

  if (current && file !== undefined && file !== current.filename) {
    throw new Error(`Rule ${id} cannot redirect a file diagnostic to ${file}`)
  }

  // The collector checks explicit project locations against the indexed artifact.
  const length = current?.code.length ?? (file === undefined ? 0 : Infinity)

  if (!Number.isSafeInteger(offset) || offset < 0 || offset > length) {
    throw new Error(`Rule ${id} reported an out-of-bounds offset: ${offset}`)
  }
}
