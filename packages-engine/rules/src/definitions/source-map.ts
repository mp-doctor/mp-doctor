import { defineRule, defineRuleOptions } from '@mp-doctor/rule-sdk'
import type { PlatformContext, RuleFile } from '@mp-doctor/types'
import { directive, mapLink, encodedMap } from '../../../../internal/source-map'
import { manifestFields } from './manifest'

/**
 * Read map assets only while visiting them, retaining just the validation result.
 * @param project - Indexed build files including excluded reference targets.
 * @param maps - Selected map paths and structural validation results.
 * @param rejected - Local maps already reported by the core parser.
 * @returns A visitor restricted to assets.
 */
function inspectMaps(
  project: PlatformContext,
  maps: Map<string, boolean>,
  rejected: Set<string>,
) {
  return Object.assign(
    (file: { filename: string }) => {
      const name = file.filename

      if (name.endsWith('.map') && !rejected.has(name)) {
        maps.set(
          name,
          encodedMap(manifestFields(project.read(name))) !== undefined,
        )
      }
    },
    { kinds: ['asset'] as const },
  )
}

/**
 * Skip the structural diagnostic only when the referring file reports a parse error.
 * @param project - Current file-level rule settings.
 * @param file - Artifact whose source map failed to parse.
 * @returns Local map path covered by the parser, if any.
 */
function rejectedMap(project: PlatformContext, file?: RuleFile) {
  if (file && project.isRuleEnabled?.('parse/error', file.filename) !== false) {
    return mapLink(file.filename, file.code).path
  }

  return undefined
}

/**
 * Check local map links, selected map contents and unreferenced maps once per build.
 */
export const invalidSourceMap = defineRule({
  meta: {
    name: 'invalid-source-map',
    description: 'Invalid source map',
    suggestion:
      'Regenerate the map or remove stale sourceMappingURL directives and orphaned maps.',
    category: 'dependency',
    recommended: false,
    defaultSeverity: 'warn',
  },
  ...defineRuleOptions({
    checkOrphans: {
      type: 'boolean',
      default: true,
      description:
        'Report maps without a sibling artifact or a local sourceMappingURL reference.',
    },
  }),
  create({ report, options }) {
    const maps = new Map<string, boolean>()
    const referenced = new Set<string>()
    const rejected = new Set<string>()
    let project: PlatformContext

    return {
      matches: {
        'parse/source-map'(_, file) {
          const path = rejectedMap(project, file)

          if (path !== undefined) {
            rejected.add(path)
          }
        },
      },
      analyzer(context) {
        project = context

        return inspectMaps(context, maps, rejected)
      },
      beforeFile(file) {
        const { filename, kind } = file

        if (kind !== 'script' && kind !== 'style') {
          return
        }

        const link = directive(filename, file.code)

        if (link?.path === undefined) {
          return
        }

        if (!project.files.has(link.path)) {
          report({
            offset: link.offset,
            feature: `Missing source map ${link.path}`,
          })

          return
        }

        referenced.add(link.path)
      },
      end() {
        for (const [file, valid] of maps) {
          const sibling = file.slice(0, -4)

          if (!valid && !rejected.has(file)) {
            report({ file, offset: 0, feature: `Invalid source map ${file}` })
          } else if (
            valid &&
            options.checkOrphans &&
            !project.files.has(sibling) &&
            !referenced.has(file)
          ) {
            report({
              file,
              offset: 0,
              feature: `Orphaned source map ${file}`,
              confidence: 'medium',
            })
          }
        }
      },
    }
  },
})
