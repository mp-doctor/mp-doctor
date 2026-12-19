import { deepStrictEqual, partialDeepStrictEqual } from 'node:assert/strict'
import { hash } from 'node:crypto'
import type {
  MatchEmitter,
  RelatedLocation,
  PlatformAdapter,
  RuleDefinition,
  RuleId,
  RuleReport,
  Targets,
} from '@mp-doctor/types'
import {
  createArtifactLocator,
  fileKind,
  locator,
  ruleOptions,
  createRuleSession,
} from './runtime'

/**
 * Create an in-memory project for each case. Include additional files in reference resolution, platform checks, and size calculations.
 */
type TestCase = {
  /**
   * Path to the main file relative to the project root.
   */
  filename: string
  /**
   * Main file contents. Asset sizes are measured in UTF-8 bytes.
   */
  code: string
  /**
   * Additional artifacts to scan alongside the main file.
   */
  files?: Record<string, string>
  /**
   * Rule options before merging defaults.
   */
  options?: unknown
  /**
   * Simulated project limit on subpackage size in bytes.
   */
  maxPackageBytes?: number
}

/**
 * Assert file names, locations, and match details in report order.
 */
type InvalidCase = TestCase & {
  /**
   * Compare only explicitly supplied fields. Lines and columns are one-based.
   */
  errors: (Partial<Omit<RuleReport, 'offset' | 'relatedLocations'>> & {
    /**
     * Generated positions in rule order. Maps are applied by the on-disk scanner.
     */
    relatedLocations?: Partial<Omit<RelatedLocation, 'source'>>[]
    line?: number
    column?: number
  })[]
}

/**
 * Run one case in memory in scan order and track project-level and file-level locations separately.
 * @param adapter - Current platform and file extensions.
 * @param targets - Project target versions.
 * @param entry - ID and definition of the rule under test.
 * @param test - Project files and rule options for the test case.
 * @returns All diagnostics in execution order.
 */
function execute(
  adapter: PlatformAdapter,
  targets: Targets,
  entry: { id: RuleId; rule: RuleDefinition },
  test: TestCase,
) {
  const { id, rule } = entry
  const options = ruleOptions(rule, test.options)
  const contents = new Map(Object.entries(test.files ?? {}))

  contents.set(test.filename, test.code)
  const files = new Set([...contents.keys()].toSorted())
  const read = (filename: string) =>
    (contents.get(filename) ?? '').replace(/^\uFEFF/, '')
  const actual: object[] = []
  const resolve = createArtifactLocator(files, read, adapter.extensions)

  const collect = testCollector(actual, resolve)
  const session = createRuleSession(
    adapter,
    {
      files,
      read,
      targets,
      maxPackageBytes: test.maxPackageBytes,
      options: key => (key === id ? options : undefined),
    },
    new Map([[id, { rule }]]),
    collect,
  )

  session.start()

  for (const filename of files) {
    const kind = fileKind(filename, adapter.extensions)
    const code = kind === 'asset' ? '' : read(filename)
    const size = Buffer.byteLength(contents.get(filename) ?? '')

    session.visit(
      {
        filename,
        code,
        kind,
        size,
        package: session.owner(filename),
        ...(kind === 'asset' && {
          digest: () => hash('sha256', contents.get(filename) ?? ''),
        }),
      },
      collect(filename, code),
    )
  }

  session.end()

  return actual
}

/**
 * Keep the full ID so platform hooks can look up rule options by the original name.
 * @param name - Name registered by the platform or supplied by the test case.
 * @returns Whether the name already includes a namespace.
 */
function isRuleId(name: string): name is RuleId {
  return /^[\w.-]+\/[\w.-]+$/.test(name)
}

/**
 * Test rules with the analyzer's option validation, parse fallback, diagnostic filtering, and line and column calculations.
 * @param platform - Platform providing file extensions, host capabilities, and project hooks.
 * @param targets - Simulated target versions.
 * @returns Synchronous assertion helpers for use with any test framework.
 * @example
 * ```typescript
 * import { createRuleTester } from '@mp-doctor/rule-sdk/testing'
 * import rule from './rule'
 * createRuleTester().run('debug', rule, {
 *   valid: [{ filename: 'a.js', code: '' }],
 *   invalid: [{ filename: 'a.js', code: 'debug()', errors: [{ line: 1, column: 1 }] }],
 * })
 * ```
 */
export function createRuleTester(
  platform?: PlatformAdapter,
  targets: Targets = {},
) {
  return {
    /**
     * Check the diagnostic count and specified location fields for each example.
     * @param name - Short rule name or fully qualified ID.
     * @param rule - Rule under test.
     * @param cases - Valid examples and examples expected to trigger diagnostics.
     * @example
     * ```typescript
     * import { createRuleTester } from '@mp-doctor/rule-sdk/testing'
     * import rule from './rule'
     * createRuleTester().run('debug', rule, { valid: [{ filename: 'a.js', code: '' }], invalid: [] })
     * ```
     */
    run(
      name: string,
      rule: RuleDefinition,
      cases: { valid: TestCase[]; invalid: InvalidCase[] },
    ) {
      const adapter = platform ?? { name: 'test', defaultOutDir: '.' }
      const registered = Object.entries(adapter.rules ?? {}).find(
        ([, item]) => item === rule,
      )
      const source = registered?.[0] ?? name
      const id: RuleId = isRuleId(source) ? source : `test/${source}`

      for (const test of [
        ...cases.valid.map(item => ({
          ...item,
          errors: [],
        })),
        ...cases.invalid,
      ]) {
        const actual = execute(adapter, targets, { id, rule }, test)
        const { filename } = test
        const { errors } = test

        deepStrictEqual(actual.length, errors.length, filename)

        for (const [index, expected] of errors.entries()) {
          partialDeepStrictEqual(actual[index], expected)
        }
      }
    },
  }
}

/**
 * Resolve generated positions in the same order as the on-disk scan.
 * @param actual - Match records to compare with the test assertions.
 * @param resolve - In-memory artifact lookup.
 * @returns Factory for project and file collectors.
 */
function testCollector(
  actual: object[],
  resolve: ReturnType<typeof createArtifactLocator>,
) {
  return function collect(file: string, code = ''): MatchEmitter {
    const locate = locator(code)

    return (_, offset, details) => {
      const { file: target, relatedLocations, ...fields } = details ?? {}
      const position =
        target === undefined
          ? { file: file || '.', ...locate(offset) }
          : resolve(target, offset).location

      actual.push({
        ...position,
        ...fields,
        ...(relatedLocations && {
          relatedLocations: relatedLocations.map(item => {
            const location: RelatedLocation = resolve(
              item.file,
              item.offset,
            ).location

            if (item.message !== undefined) {
              location.message = item.message
            }

            return location
          }),
        }),
      })
    }
  }
}
