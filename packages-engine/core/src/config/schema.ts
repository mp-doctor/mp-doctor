import * as v from 'valibot'
import {
  calendarDate,
  dictionary,
  recordOf,
} from '../../../../internal/validation'
import { customSchema } from './custom'
import {
  autoDowngrade,
  definitionSchema,
  level,
  presetSchema,
  ruleSchema,
} from './registry'

/**
 * Plugin name used in build hooks and error messages.
 */
export const PLUGIN_NAME = 'mp-doctor'

/**
 * Output format constraints shared by the CLI and config files.
 */
export const formats = v.array(
  v.picklist(['console', 'json', 'html', 'sarif', 'prompt']),
)

/**
 * Build failure threshold.
 */
export const threshold = v.picklist(['never', 'error', 'warn'])

/**
 * MDN and the base library both use numeric version components.
 */
const version = v.optional(v.pipe(v.string(), v.regex(/^\d+(?:\.\d+)*$/)))

/**
 * Require at least one nonblank glob or rule name.
 */
const patterns = v.pipe(
  v.array(
    v.pipe(
      v.string(),
      v.check(value => !!value.trim()),
    ),
  ),
  v.nonEmpty(),
)

/**
 * Validate CLI and untyped input so configuration typos surface as errors.
 */
const fields = v.strictObject({
  root: v.optional(v.string()),
  outDir: v.optional(v.string()),
  platform: v.optional(v.string()),
  platforms: v.optional(v.array(v.unknown())),
  targets: v.optional(recordOf(version)),
  browserslist: v.optional(
    v.union([
      v.pipe(v.string(), v.nonEmpty()),
      v.pipe(v.array(v.string()), v.nonEmpty()),
    ]),
  ),
  customRules: v.optional(v.array(customSchema)),
  rules: v.optional(ruleSchema),
  autoDowngrade,
  extends: v.optional(v.array(v.union([v.string(), presetSchema]))),
  plugins: v.optional(
    recordOf(
      v.object({
        rules: recordOf(definitionSchema),
        presets: v.optional(recordOf(presetSchema)),
      }),
    ),
  ),
  reportOptions: v.optional(
    v.pipe(
      dictionary,
      v.strictObject({
        prompt: v.optional(
          v.pipe(
            dictionary,
            v.strictObject({
              includeSnippet: v.optional(v.boolean()),
              includeSuggestion: v.optional(v.boolean()),
              includeExisting: v.optional(v.boolean()),
              maxFindings: v.optional(
                v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
              ),
            }),
          ),
        ),
        includeReferences: v.optional(v.boolean()),
        includeFileSizes: v.optional(v.boolean()),
        includeSupported: v.optional(v.boolean()),
        includeSourceContext: v.optional(v.boolean()),
        origin: v.optional(v.picklist(['application', 'dependency'])),
        includeGuarded: v.optional(v.boolean()),
        includeExisting: v.optional(v.boolean()),
        minSeverity: v.optional(v.picklist(['info', 'warn', 'error'])),
      }),
    ),
  ),
  overrides: v.optional(
    v.array(
      v.strictObject({
        files: patterns,
        rules: v.pipe(
          recordOf(level),
          v.check(value => Object.keys(value).length > 0),
        ),
      }),
    ),
  ),
  ignores: v.optional(
    v.array(
      v.strictObject({
        files: patterns,
        rules: v.pipe(
          patterns,
          v.check(ids => new Set(ids).size === ids.length),
        ),
        reason: v.optional(
          v.pipe(
            v.string(),
            v.check(value => !!value.trim()),
          ),
        ),
        expires: v.optional(calendarDate),
      }),
    ),
  ),
  exclude: v.optional(v.array(v.string())),
  maxPackageBytes: v.optional(
    v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
  ),
  reports: v.optional(formats),
  reportDir: v.optional(v.string()),
  failOn: v.optional(threshold),
  baseline: v.optional(v.pipe(v.string(), v.nonEmpty())),
  updateBaseline: v.optional(v.boolean()),
})

/**
 * Require an options object even when every individual setting is optional.
 */
export const schema = v.pipe(dictionary, fields)
