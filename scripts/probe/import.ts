import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import * as v from 'valibot'
import {
  legacyRules,
  probeRules,
  runtimeSupport,
} from '../../packages-platforms/_shared/runtime.ts'
import { projects } from './build.ts'

/**
 * Keep only numeric release strings. Never substitute the client version for the SDK.
 */
const version = v.pipe(v.string(), v.regex(/^\d{1,6}(?:\.\d{1,6}){0,5}$/))

/**
 * Require every probe and reject additional client or device metadata.
 * @param id - Record format.
 * @param rules - Required measurements for this format.
 * @returns Strict device record validator.
 */
function protocol(id: number, rules: ReadonlyMap<string, string>) {
  return v.strictObject({
    schema: v.literal(id),
    platform: v.picklist(projects.map(([platform]) => platform)),
    environment: v.literal('device'),
    os: v.picklist(['ios', 'android']),
    system: version,
    client: version,
    sdk: v.pipe(
      version,
      v.check(value => value.includes('.') && /[1-9]/.test(value)),
    ),
    checks: v.strictObject(
      Object.fromEntries(
        Array.from(rules.keys(), name => [
          name,
          v.picklist(['pass', 'absent', 'invalid', 'error']),
        ]),
      ),
    ),
  })
}

/**
 * Older device records lack the two constructor checks.
 */
const schema = v.union([protocol(1, legacyRules), protocol(2, probeRules)])

/**
 * Validated, privacy-limited device record.
 */
type Sample = v.InferOutput<typeof schema>

/**
 * Validate all supplied rows before replacing the reviewed observations.
 * @param path - File with a single native record, a JSON array or stdin via a dash.
 * @returns Validated samples in schema field order.
 */
function readSamples(path: string) {
  const raw = readFileSync(path === '-' ? 0 : path, 'utf8')
  const input: unknown = JSON.parse(raw)
  const rows = Array.isArray(input) ? input : [input]
  const result = v.safeParse(v.array(schema), rows)

  if (!result.success) {
    const field = v.getDotPath(result.issues[0]) ?? 'record'

    throw new Error(
      `Invalid device sample in ${path} at ${field}. Check the platform, device confirmation, versions and probe results.`,
    )
  }

  return result.output
}

/**
 * Merge by the complete validated record so conflicting measurements stay visible.
 * @param file - Repository evidence file or an isolated test copy.
 * @param paths - User-supplied JSON files or a dash for stdin.
 * @param write - Persist the merged records only after successful validation.
 * @returns Canonically ordered observations for the coverage report.
 */
export function importSamples(file: string, paths: string[], write: boolean) {
  const previous = readSamples(file)
  const incoming = paths.flatMap(readSamples)

  if (paths.length && !incoming.length) {
    throw new Error('No device samples found.')
  }

  const unique = new Map(
    [...previous, ...incoming].map(row => [JSON.stringify(row), row]),
  )
  const merged = Array.from(unique)
    .toSorted(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([, row]) => row)

  if (write && paths.length) {
    const temp = `${file}.${process.pid}.tmp`

    writeFileSync(temp, `${JSON.stringify(merged, null, 2)}\n`, { flag: 'wx' })
    renameSync(temp, file)
  }

  return merged
}

/**
 * Show missing platforms, single-OS snapshots and unresolved measurements.
 * @param rows - Stored records plus any proposed import.
 */
function report(rows: Sample[]) {
  for (const [platform] of projects) {
    const groups = Map.groupBy(
      rows.filter(row => row.platform === platform),
      row => row.sdk,
    )
    const support = runtimeSupport(platform, rows)

    if (!groups.size) {
      console.log(`${platform}: no device samples`)
    }

    for (const [sdk, records] of groups) {
      const systems = Array.from(new Set(records.map(row => row.os))).join(', ')

      console.log(`${platform} ${sdk} (${systems}, ${records.length} records)`)

      for (const [name, rule] of probeRules) {
        const evidence = Array.from(
          new Set(
            records.map(row => `${row.os}=${row.checks[name] ?? 'unmeasured'}`),
          ),
        )

        console.log(
          `  ${name}: ${support[sdk]?.[rule] ?? 'unknown'} [${evidence.join(', ')}]`,
        )
      }
    }
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const preview = args[0] === '--report'
  const file = fileURLToPath(
    new URL('../../packages-platforms/_shared/runtime.json', import.meta.url),
  )

  if (!preview && !args.length) {
    throw new Error('Usage: pnpm probe:import <file.json ... | ->')
  }

  report(importSamples(file, preview ? args.slice(1) : args, !preview))
}
