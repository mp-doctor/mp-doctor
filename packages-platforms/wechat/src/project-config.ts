import { atLeast } from '@mp-doctor/rule-sdk/runtime'
import type { MatchEmitter } from '@mp-doctor/types'
import * as v from 'valibot'
import { dictionary } from '../../../internal/validation'
import type { jsonLocator } from '../../_shared/json'
import { validationError } from '../../_shared/json'

/**
 * Check the debug version and minification options explicitly set in DevTools.
 * @param raw - Parsed contents of project.config.json.
 * @param locate - Position lookup for the project settings.
 * @param target - Minimum target base library version.
 * @param emit - Record a diagnostic.
 */
export function inspectProjectConfig(
  raw: unknown,
  locate: ReturnType<typeof jsonLocator>,
  target: string | undefined,
  emit: MatchEmitter,
) {
  const result = v.safeParse(
    v.pipe(
      dictionary,
      v.object({
        libVersion: v.optional(v.string()),
        setting: v.optional(
          v.pipe(
            dictionary,
            v.object({
              minified: v.optional(v.boolean()),
              minifyWXSS: v.optional(v.boolean()),
              minifyWXML: v.optional(v.boolean()),
            }),
          ),
        ),
      }),
    ),
    raw,
  )

  if (!result.success) {
    const error = validationError(result.issues, locate)

    emit('parse/error', error.offset, { feature: error.feature })

    return
  }

  const { libVersion, setting } = result.output

  if (
    target !== undefined &&
    libVersion !== undefined &&
    /^\d+(?:\.\d+)*$/.test(libVersion) &&
    !atLeast(libVersion, target)
  ) {
    emit('wechat/project-version', locate(['libVersion'], true), {
      feature: `Debug base library ${libVersion} is older than target ${target}`,
    })
  }

  for (const [key, value] of Object.entries(setting ?? {})) {
    if (value === false) {
      emit('wechat/minification', locate(['setting', key], true), {
        feature: `setting.${key} is disabled`,
      })
    }
  }
}
