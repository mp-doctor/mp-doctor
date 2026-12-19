import * as v from 'valibot'
import { calendarDate } from './validation'

/**
 * Reject empty labels while retaining the original spelling of versions and hashes.
 */
const label = v.pipe(
  v.string(),
  v.check(value => value.trim().length > 0),
)

/**
 * Require an explicit offset so sorting produces the same timeline on every machine.
 */
export const buildMetadata = v.object({
  commit: v.exactOptional(label),
  version: v.exactOptional(label),
  time: v.exactOptional(
    v.pipe(
      v.string(),
      v.isoTimestamp(),
      v.check(
        value =>
          v.is(calendarDate, value.slice(0, 10)) &&
          Number.isFinite(Date.parse(value)),
        'Invalid build time',
      ),
    ),
  ),
})
