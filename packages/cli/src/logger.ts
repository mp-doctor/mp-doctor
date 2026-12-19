import { createConsola, LogLevels } from 'consola'

/**
 * Print the selected terminal report even when running tests.
 */
export const logger = createConsola({
  level: LogLevels.info,
  formatOptions: { date: false },
})
