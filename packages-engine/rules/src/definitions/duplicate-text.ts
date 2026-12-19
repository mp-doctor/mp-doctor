import { hash } from 'node:crypto'
import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'

/**
 * Compare complete nonblank artifacts by digest without retaining their text.
 * @param kind - Text artifact category selected by the platform.
 * @returns A rule reporting each additional occurrence at the start of the copy.
 */
function duplicateText(kind: 'style' | 'template') {
  return defineRule({
    meta: {
      name: `duplicate-${kind}`,
      description: `Duplicate ${kind}`,
      suggestion: `Check relative references and component isolation before sharing this ${kind}.`,
      recommended: false,
      category: 'dependency',
      defaultSeverity: 'warn',
    },
    ...defineRuleOptions({
      minBytes: {
        type: 'integer',
        minimum: 0,
        default: 0,
        description: 'Minimum emitted file size in bytes.',
      },
    }),
    create({ report, options }) {
      const first = new Map<string, string>()
      const copies = new Map<string, string>()

      return {
        beforeFile(file) {
          if (
            file.kind !== kind ||
            file.size < options.minBytes ||
            !file.code.trim()
          ) {
            return
          }

          const digest = hash('sha256', file.code)
          const original = first.get(digest)

          if (original === undefined) {
            first.set(digest, file.filename)
          } else {
            copies.set(file.filename, original)
          }
        },
        end() {
          for (const [file, original] of copies) {
            report({
              file,
              offset: 0,
              feature: `Duplicate of ${original}`,
              relatedLocations: [
                { file: original, offset: 0, message: `Original ${kind}` },
              ],
            })
          }
        },
      }
    },
  })
}

/**
 * Compare styles classified by the active adapter.
 */
export const duplicateStyle = duplicateText('style')

/**
 * Compare templates classified by the active adapter.
 */
export const duplicateTemplate = duplicateText('template')
