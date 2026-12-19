import * as v from 'valibot'

/**
 * Valibot object and record schemas also accept arrays, including an empty list.
 * Require a JSON object before reading a dictionary or an optional-only object.
 */
export const dictionary = v.custom<Record<string, unknown>>(
  value => typeof value === 'object' && value !== null && !Array.isArray(value),
  'Invalid input. Expected a JSON object.',
)

/**
 * Require an object for string-keyed configuration maps, including empty ones.
 * @param schema - Validator for individual values.
 * @returns A record schema that rejects arrays.
 */
export function recordOf<const T extends v.GenericSchema>(schema: T) {
  return v.pipe(dictionary, v.record(v.string(), schema))
}

/**
 * Preserve literal JSON names such as "constructor" that record parsers skip.
 * @param schema - Validator for one named entry.
 * @returns A validated object with every own key and precise error paths.
 */
export function literalRecord<T>(schema: v.GenericSchema<unknown, T>) {
  return v.pipe(
    dictionary,
    v.rawTransform(({ dataset, addIssue, NEVER }) => {
      const input = dataset.value
      const entries: [string, T][] = []

      for (const [key, value] of Object.entries(input)) {
        const result = v.safeParse(schema, value, { abortEarly: true })

        if (!result.success) {
          const issue = result.issues[0]

          addIssue({
            message: issue.message,
            path: [
              { type: 'object', origin: 'value', input, key, value },
              ...(issue.path ?? []),
            ],
          })

          return NEVER
        }

        entries.push([key, result.output])
      }

      return Object.fromEntries(entries)
    }),
  )
}

/**
 * Reject invalid calendar dates even when JavaScript normalizes them into the next month.
 */
export const calendarDate = v.pipe(
  v.string(),
  v.isoDate(),
  v.check(value => {
    const date = new Date(value)

    return (
      Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
    )
  }, 'Expected a valid UTC date'),
)
