import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'

/**
 * The default limit per asset is 500 KiB. Enable this check only when the rule or a related preset is explicitly selected.
 */
export const assetSize = defineRule({
  meta: {
    name: 'asset-size',
    description: 'Asset size limit exceeded',
    category: 'performance',
    defaultSeverity: 'warn',
    recommended: false,
    suggestion:
      'Compress or load large assets on demand. Set maxBytes to change the per-file limit.',
  },
  ...defineRuleOptions({
    maxBytes: {
      type: 'integer',
      minimum: 1,
      default: 500 * 1024,
      description: 'Maximum bytes per asset, excluding source maps.',
    },
  }),
  create({ options, report }) {
    return {
      asset({ size, filename }) {
        if (!/\.map$/i.test(filename) && size > options.maxBytes) {
          report({ offset: 0, feature: `${size} B > ${options.maxBytes} B` })
        }
      },
    }
  },
})

/**
 * Report each extra copy once and identify the first path in deterministic scan order.
 */
export const duplicateAsset = defineRule({
  meta: {
    name: 'duplicate-asset',
    description: 'Duplicate asset',
    recommended: false,
    category: 'performance',
    defaultSeverity: 'warn',
    suggestion: 'Reuse one copy where package boundaries allow it.',
  },
  create({ report }) {
    return {
      duplicateAsset(file, original) {
        report({
          offset: 0,
          relatedLocations: [
            { file: original, offset: 0, message: 'Original asset' },
          ],
          feature: `Duplicate of ${original} (${file.size} B)`,
        })
      },
    }
  },
})

/**
 * Check raw script and style bytes before parsing, including malformed files.
 * @param kind - Platform file classification.
 * @param limit - Default per-file limit in bytes.
 * @returns A performance rule with a configurable byte limit.
 */
function textSize(kind: 'script' | 'style', limit: number) {
  return defineRule({
    meta: {
      name: `large-${kind}`,
      description: `Large ${kind} file`,
      category: 'performance',
      recommended: false,
      defaultSeverity: 'warn',
      suggestion:
        kind === 'script'
          ? 'Split large scripts and remove unused dependencies.'
          : 'Remove unused styles and share repeated declarations.',
    },
    ...defineRuleOptions({
      maxBytes: {
        type: 'integer',
        minimum: 1,
        default: limit,
        description: `Maximum bytes per ${kind} file.`,
      },
    }),
    create({ options, report }) {
      return {
        beforeFile(file) {
          if (file.kind === kind && file.size > options.maxBytes) {
            report({
              offset: 0,
              feature: `${file.size} B > ${options.maxBytes} B`,
            })
          }
        },
      }
    },
  })
}

/**
 * Default to 500 KiB per generated script.
 */
export const largeScript = textSize('script', 500 * 1024)

/**
 * Default to 100 KiB per generated stylesheet.
 */
export const largeStyle = textSize('style', 100 * 1024)

/**
 * Count Base64 payload bytes as shipped, including padding and excluding the data URL prefix.
 */
export const largeInlineAsset = defineRule({
  meta: {
    name: 'large-inline-asset',
    description: 'Large inline Base64 asset',
    category: 'performance',
    recommended: false,
    defaultSeverity: 'warn',
    suggestion:
      'Move the encoded resource to a separate file or reduce its size.',
  },
  ...defineRuleOptions({
    maxBytes: {
      type: 'integer',
      minimum: 1,
      default: 10 * 1024,
      description:
        'Maximum encoded bytes per Base64 data URL, excluding the prefix.',
    },
  }),
  create({ options, report }) {
    return {
      beforeFile(file) {
        if (file.kind === 'asset' || file.size <= options.maxBytes) {
          return
        }

        const data = /\bdata:[^\s,"'()<>]*;base64,([a-z0-9+/]+={0,2})/gi

        for (const match of file.code.matchAll(data)) {
          const bytes = match[1]?.length ?? 0

          if (bytes > options.maxBytes) {
            report({
              offset: match.index,
              feature: `${bytes} B > ${options.maxBytes} B`,
            })
          }
        }
      },
    }
  },
})

/**
 * Report selected source map files without decoding their contents.
 */
export const sourceMapInPackage = defineRule({
  meta: {
    name: 'source-map-in-package',
    description: 'Source map in the build package',
    category: 'performance',
    recommended: false,
    defaultSeverity: 'warn',
    suggestion: 'Store source maps outside the published package.',
  },
  create({ report }) {
    return {
      asset({ filename }) {
        if (/\.map$/i.test(filename)) {
          report({ offset: 0 })
        }
      },
    }
  },
})
