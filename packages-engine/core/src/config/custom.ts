import { syncResult } from '@mp-doctor/rule-sdk/runtime'
import type { CustomRule, RuleDefinition } from '@mp-doctor/types'
import * as v from 'valibot'

/**
 * Naming constraints for custom rule IDs.
 */
const customId = v.pipe(v.string(), v.regex(/^custom\/[a-zA-Z0-9][\w.-]*$/))

/**
 * Validate callbacks and report text in untyped config files.
 */
export const customSchema = v.strictObject({
  id: customId,
  feature: v.pipe(v.string(), v.nonEmpty()),
  suggestion: v.pipe(v.string(), v.nonEmpty()),
  check: v.function(),
})

/**
 * Legacy callbacks accept only text artifacts. The SDK validates all reported locations.
 */
const matches = v.array(
  v.strictObject({
    offset: v.number(),
    feature: v.optional(v.pipe(v.string(), v.nonEmpty())),
    guarded: v.optional(v.boolean()),
    confidence: v.optional(v.picklist(['high', 'medium'])),
  }),
)

/**
 * Wrap a project's existing check callback in a synchronous rule created for each scan.
 * @param rule - Custom text rule.
 * @returns A rule definition that can run alongside plugins.
 */
export function customDefinition(rule: CustomRule): RuleDefinition {
  const { id, feature, suggestion } = rule

  return {
    meta: { name: id, description: feature, suggestion, category: 'custom' },
    create({ report, targets }) {
      return {
        beforeFile(file) {
          if (file.kind === 'asset') {
            return
          }

          const result = syncResult(
            rule.check({
              file: file.filename,
              code: file.code,
              package: file.package,
              targets: { ...targets },
            }),
            `Rule ${id} check`,
          )

          v.parse(matches, result)

          for (const match of result) {
            report(match)
          }
        },
      }
    },
  }
}
